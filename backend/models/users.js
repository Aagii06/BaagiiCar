const Sequelize = require("sequelize");
const { Op } = Sequelize;
const bcrypt = require("bcrypt");
const { roles, maxAdmins } = require("../config/constants");
const { phoneVerifyDeadline } = require("../helper/phoneVerifyDeadline");

module.exports = (sequelize, DataTypes) => {
  class users extends Sequelize.Model {
    static associate({ cars, dealers, users }) {
      this.hasMany(cars, { as: "cars", foreignKey: "user_id" });
      this.belongsTo(dealers, { as: "dealer", foreignKey: "dealer_id" });
      this.belongsTo(users, { as: "createdBy", foreignKey: "created_by" });
      this.belongsTo(users, { as: "updatedBy", foreignKey: "updated_by" });
      this.belongsTo(users, { as: "deletedBy", foreignKey: "deleted_by" });
    }
    toJSON() {
      let values = Object.assign({}, this.get());
      delete values.password;
      return values;
    }
  }

  users.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

      profile: { type: DataTypes.STRING },
      username: { type: DataTypes.STRING },
      phonenumber: { type: DataTypes.STRING },
      // SMS кодоор баталгаажсан огноо (null - баталгаажаагүй)
      phone_verified_at: { type: DataTypes.STRING },
      // Энэ хугацаанд баталгаажуулаагүй бол блоклогдоно (helper/phoneVerifyHelper.js; ADMIN-д null)
      phone_verify_deadline: { type: DataTypes.STRING },
      firstname: { type: DataTypes.STRING },
      lastname: { type: DataTypes.STRING },
      email: { type: DataTypes.STRING },
      password: { type: DataTypes.STRING },
      forgot_pass_token: { type: DataTypes.STRING },
      forgot_pass_expire_date: { type: DataTypes.STRING },
      language: { type: DataTypes.STRING },
      role: { type: DataTypes.STRING },
      // ADMIN / DEALER эрхтэй хэрэглэгчийн харьяалах дилер
      dealer_id: { type: DataTypes.INTEGER },

      status: { type: DataTypes.STRING },
      created_by: { type: DataTypes.INTEGER },
      updated_by: { type: DataTypes.INTEGER },
      deleted_by: { type: DataTypes.INTEGER },
      pass_changed_by: { type: DataTypes.INTEGER },
      created_at: { type: DataTypes.STRING },
      updated_at: { type: DataTypes.STRING },
      deleted_at: { type: DataTypes.STRING },
      pass_changed_at: { type: DataTypes.STRING },
    },
    {
      sequelize,
      tableName: "users",
      modelName: "users",
      timestamps: false,
    },
  );

  users.softDelete = true;

  users.beforeSave(async (data, options) => {
    // Дугаар солигдвол дахин баталгаажуулна. ADMIN-аас бусад нь хугацаандаа баталгаажуулаагүй бол блоклогдоно;
    // админ блокоос гаргавал (blocked → active) дахин шинэ хугацаа өгнө.
    if (
      !data.isNewRecord &&
      data.changed("phonenumber") &&
      !data.changed("phone_verified_at")
    )
      data.phone_verified_at = null;
    if (data.role === roles.admin || data.phone_verified_at)
      data.phone_verify_deadline = null;
    else if (
      !data.phone_verify_deadline ||
      data.changed("phonenumber") ||
      data.previous("status") === "deleted" ||
      (data.changed("status") && data.previous("status") === "blocked")
    )
      data.phone_verify_deadline = phoneVerifyDeadline();

    // Бүртгэлтэй хэрэглэгчийг (DEALER г.м.) шууд ADMIN болгохгүй - устгасны дараа (status = deleted)
    // ижил дугаараар админаар бүртгэхэд тэр бүртгэл нь сэргэж ADMIN болно (api/users/controller.js)
    if (
      !data.isNewRecord &&
      data.changed("role") &&
      data.role === roles.admin &&
      data.previous("status") !== "deleted"
    )
      throw "Бүртгэлтэй хэрэглэгчийг админ болгох боломжгүй. Устгаад дахин админаар бүртгэнэ үү";

    // ADMIN эрхтэй хэрэглэгч maxAdmins-аас хэтрэхгүй
    if (
      data.role === roles.admin &&
      data.status !== "deleted" &&
      (data.isNewRecord || data.changed("role") || data.changed("status"))
    ) {
      const admins = await users.count({
        where: {
          role: roles.admin,
          status: { [Op.ne]: "deleted" },
          ...(data.id && { id: { [Op.ne]: data.id } }),
        },
        transaction: options.transaction,
      });
      if (admins >= maxAdmins)
        throw `Админ эрхтэй хэрэглэгч ${maxAdmins}-аас олон байж болохгүй`;
    }
    // Зөвхөн нууц үг өөрчлөгдсөн үед hash хийнэ (давхар hash хийхээс сэргийлнэ)
    if (data.password && data.changed("password")) {
      const salt = await bcrypt.genSalt(8);
      const hashedPassword = await bcrypt.hash(data.password, salt);
      data.password = hashedPassword;
    }
    let errorMessage = "";
    if (data.phonenumber) {
      const isPhonenumber = await users
        .count({
          where: {
            phonenumber: data.phonenumber,
            status: { [Op.ne]: "deleted" },
            id: { [Op.ne]: data.id },
          },
          transaction: options.transaction,
        })
        .then((count) => count <= 0);

      if (!isPhonenumber) errorMessage += "Утасны дугаар давхардаж байна";
    }

    if (data.email) {
      // Email duplicate check
      const isEmail = await users
        .count({
          where: {
            email: data.email,
            status: { [Op.ne]: "deleted" },
            id: { [Op.ne]: data.id },
          },
          transaction: options.transaction,
        })
        .then((count) => count <= 0);
      if (!isEmail) {
        errorMessage += errorMessage !== "" ? ", " : "";
        errorMessage += "И-мэйл хаяг давхардаж байна";
      }
    }

    if (errorMessage !== "") throw errorMessage;
  });

  users.beforeUpdate(async (data, options) => {
    const changedFields = data.changed() || [];

    let isDelete = false;
    changedFields.forEach((field) => {
      if (field === "status" && data.dataValues[field] === "deleted")
        isDelete = true;
    });
    if (isDelete) {
      // Хэрэглэгчийг устгахад түүний идэвхтэй зарууд мөн устгагдана
      await sequelize.models.cars.update(
        {
          status: "deleted",
          deleted_by: data.deleted_by,
          deleted_at: data.deleted_at,
        },
        {
          where: { user_id: data.id, status: "active" },
          transaction: options.transaction,
        },
      );
    }
  });

  return users;
};
