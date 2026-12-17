const bcrypt = require("bcrypt");
const moment = require("moment");

const { users, dealers, sequelize, op } = require("../../models");

const { uploadImage } = require("../../helper/fileHelper");
const {
  authLogin,
  BLOCKED_MESSAGE,
  signPasswordReset,
  readPasswordReset,
} = require("../../middleware/auth");
const { saveLog } = require("../../utils/logHelper");
const { roles } = require("../../config/constants");
const {
  sendEmailOtp,
  verifyEmailOtp,
  releaseEmail,
  sendPhoneVerify,
  confirmPhoneVerify,
  sendPhoneChange,
  confirmPhoneChange,
  sendPhoneOtp,
  verifyPhoneOtp,
} = require("../../helper/otpHelper");

module.exports.save = async (req, res) => {
  let result = { success: false, data: null, message: "Амжилттай" };

  let { id, modifyData, by, at, ...body } = req.body;
  let { files, loggedUser } = req;

  // Админ бус хэрэглэгч зөвхөн өөрийн мэдээллийг засна, эрхээ өөрчилж чадахгүй
  if (loggedUser?.role !== roles.admin) {
    if (!id || id + "" !== loggedUser?.id + "") {
      result.message = "Зөвхөн өөрийн мэдээллийг засах боломжтой";
      return res.status(200).json(result);
    }
    delete body.role;
    delete body.status;
  }
  // Баталгаажуулалтыг зөвхөн /phone-verify-ээр
  delete body.phone_verified_at;
  delete body.phone_verify_deadline;
  // Засах үед нууц үгийг /change-password-оор солино
  if (id) {
    delete body.password;
    delete body.password_confirm;
  }

  const t = await sequelize.transaction();
  try {
    const action = id ? "updated" : "created";

    const image = await uploadImage("users", files);
    if (image) body = Object.assign(body, { profile: image });

    // Хэрэглэгч өөрийн дилерийг сольж чадахгүй, лого дилерийн бүртгэл рүү шилжсэн
    if (loggedUser?.role !== roles.admin) delete body.dealer_id;
    delete body.logo;

    let item = null;
    if (id) {
      // update
      item = await users
        .update(
          { ...body, updated_by: by, updated_at: at },
          {
            where: { id, status: { [op.ne]: "deleted" } },
            transaction: t,
            individualHooks: true,
          },
        )
        .then(async () => await users.findByPk(id, { raw: true }));
    } else {
      // create - хэрэв ижил утасны дугаартай устгагдсан хэрэглэгч байвал сэргээнэ
      const deletedUser = body.phonenumber
        ? await users.findOne({
            where: { phonenumber: body.phonenumber, status: "deleted" },
            transaction: t,
          })
        : null;

      if (deletedUser) {
        item = await users
          .update(
            {
              ...body,
              status: "active",
              updated_by: by,
              updated_at: at,
              deleted_by: null,
              deleted_at: null,
            },
            {
              where: { id: deletedUser.id },
              transaction: t,
              individualHooks: true,
            },
          )
          .then(
            async () =>
              await users.findByPk(deletedUser.id, {
                raw: true,
                transaction: t,
              }),
          );
      } else {
        item = await users.create(
          { ...body, status: "active", created_by: by, created_at: at },
          { transaction: t, individualHooks: true },
        );
      }
    }

    if (item) {
      await saveLog(
        {
          object_name: "users",
          object_id: item.id,
          log_action: action,
          modify_data: JSON.stringify(modifyData),
          created_by: by,
          created_at: at,
        },
        t,
      );
    }

    await t.commit();
    result.success = true;
    result.data = { id };
    return res.status(200).json(result);
  } catch (error) {
    await t.rollback();
    console.log(error);
    result.success = false;
    result.data = error;
    result.message = typeof error === "string" ? error : "Алдаа";
    return res.status(200).json(result);
  }
};

// Админ шинэ хэрэглэгч нэмэх (ямар ч эрхтэй, админ эрхтэй ч байж болно)
module.exports.create = async (req, res) => {
  let result = { success: false, data: null, message: "Амжилттай" };

  const {
    phonenumber,
    firstname,
    lastname,
    email,
    role,
    profile,
    dealer_id,
    password,
    by,
    at,
  } = req.body;
  const body = {
    phonenumber,
    firstname: firstname || null,
    lastname: lastname || null,
    email: email || null,
    role,
    // Профайл зураг (/api/upload/image-ээр uploads/users-д хадгалсан файлын нэр)
    profile: profile || null,
    // Дилерт зөвхөн ADMIN / DEALER харьяалагдана
    dealer_id: [roles.admin, roles.dealer].includes(role)
      ? dealer_id || null
      : null,
    password,
  };

  // Дилер эрхтэй хэрэглэгч заавал дилерт харьяалагдана
  if (role === roles.dealer && !body.dealer_id)
    return res.status(200).json({
      ...result,
      message: "Дилер эрхтэй хэрэглэгчид дилер сонгоно уу",
    });
  if (body.dealer_id) {
    const found = await dealers.count({
      where: { id: body.dealer_id, status: ["active", "inactive"] },
    });
    if (!found)
      return res
        .status(200)
        .json({ ...result, message: "Сонгосон дилер олдсонгүй" });
  }

  const t = await sequelize.transaction();
  try {
    // Ижил утасны дугаартай устгагдсан хэрэглэгч байвал сэргээнэ
    let item = await users.findOne({
      where: { phonenumber, status: "deleted" },
      transaction: t,
    });

    if (item) {
      await item.update(
        {
          ...body,
          status: "active",
          updated_by: by,
          updated_at: at,
          deleted_by: null,
          deleted_at: null,
        },
        { transaction: t },
      );
    } else {
      item = await users.create(
        { ...body, status: "active", created_by: by, created_at: at },
        { transaction: t },
      );
    }

    await saveLog(
      {
        object_name: "users",
        object_id: item.id,
        log_action: "created",
        log_action_mn: "Админ нэмсэн",
        created_by: by,
        created_at: at,
      },
      t,
    );

    await t.commit();
    result.success = true;
    result.data = { id: item.id };
    return res.status(200).json(result);
  } catch (error) {
    await t.rollback();
    console.log(error);
    result.message = typeof error === "string" ? error : "Алдаа";
    return res.status(200).json(result);
  }
};

module.exports.login = async (req, res) => {
  let result = { success: true, data: null, message: "" };

  const { phonenumber, password } = req.body;
  try {
    const findUser = await users.findOne({
      where: { phonenumber, status: "active" },
      attributes: ["id", "password", "role"],
      raw: true,
    });
    if (findUser) {
      const currentPassword = findUser.password
        ? findUser.password.toString().replace(/^\$2y/, "$2a")
        : "";
      const isPasswordMatch = await bcrypt.compare(password, currentPassword);

      if (!isPasswordMatch) {
        result.success = false;
        result.message = "Хэрэглэгчийн утасны дугаар эсвэл нууц үг буруу байна";
        return res.status(200).json(result);
      } else {
        delete findUser.password;
        const { success, user, message } = await findUserData(findUser.id);
        // if user data find
        if (success) {
          authLogin(user, async (token) => {
            result.success = true;
            result.data = { token, loggedUser: user };
            console.log(user.phonenumber + " logged in system");
            return res.status(200).json(result);
          });
        } else {
          result.success = false;
          result.message = message;
          return res.status(200).json(result);
        }
      }
    } else {
      // Блоклогдсон бол нууц үг зөв үед л шалтгааныг хэлнэ
      const blocked = await users.findOne({
        where: { phonenumber, status: "blocked" },
        attributes: ["password"],
        raw: true,
      });
      const blockedMatch =
        blocked?.password &&
        (await bcrypt.compare(
          password,
          blocked.password.toString().replace(/^\$2y/, "$2a"),
        ));
      result.success = false;
      result.message = blockedMatch
        ? BLOCKED_MESSAGE
        : "Хэрэглэгчийн утасны дугаар эсвэл нууц үг буруу байна";
      return res.status(200).json(result);
    }
  } catch (error) {
    console.log(error);
    result.success = false;
    result.message = "Алдаа!";
    return res.status(200).json(result);
  }
};

// --- Нууц үгээ мартсан: бүртгэлтэй утас руу SMS код → кодоор баталгаажуулж 30 минутын токен → шинэ нууц үг ----
// Код хэрэглэгч бүрт тусдаа (purpose = "user-forgot:<id>"). Бүртгэлгүй дугаарт код илгээхгүй,
// шинээр бүртгүүлэхийг сануулна.
const forgotPurpose = (userId) => `user-forgot:${userId}`;
const findForgotUser = (phonenumber) =>
  users.findOne({
    where: { phonenumber, status: "active" },
    attributes: ["id", "phonenumber"],
    raw: true,
  });

module.exports.forgotSend = async (req, res) => {
  try {
    const user = await findForgotUser(req.body.phonenumber);
    if (!user)
      return res.status(200).json({
        success: false,
        data: null,
        message: "Энэ утасны дугаар бүртгэлгүй байна. Шинээр бүртгүүлнэ үү",
      });
    return res
      .status(200)
      .json(await sendPhoneOtp(user.phonenumber, forgotPurpose(user.id)));
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

module.exports.forgotVerify = async (req, res) => {
  try {
    const user = await findForgotUser(req.body.phonenumber);
    if (!user)
      return res
        .status(200)
        .json({ success: false, data: null, message: "Код буруу байна" });
    const verified = await verifyPhoneOtp(
      user.phonenumber,
      forgotPurpose(user.id),
      req.body.code,
    );
    if (!verified.success)
      return res
        .status(200)
        .json({ success: false, data: null, message: verified.message });
    return res.status(200).json({
      success: true,
      data: { reset_token: signPasswordReset(user.id) },
      message: "",
    });
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Алдаа" });
  }
};

// Код утсанд ирсэн тул утсыг мөн баталгаажсан гэж тооцно (hook phone_verify_deadline-ийг null болгоно)
module.exports.forgotReset = async (req, res) => {
  const { reset_token, password, at } = req.body;
  try {
    const id = readPasswordReset(reset_token);
    if (!id)
      return res.status(200).json({
        success: false,
        data: null,
        message: "Хугацаа дууссан байна. Дахин код авна уу",
      });
    const user = await users.findOne({ where: { id, status: "active" } });
    if (!user)
      return res.status(200).json({
        success: false,
        data: null,
        message: "Хэрэглэгчийн мэдээлэл олдсонгүй",
      });
    const t = await sequelize.transaction();
    try {
      await user.update(
        {
          password,
          phone_verified_at: user.phone_verified_at || at,
          pass_changed_by: id,
          pass_changed_at: at,
          updated_at: at,
        },
        { transaction: t },
      );
      await saveLog(
        {
          object_name: "users",
          object_id: id,
          log_action: "reset_password",
          log_action_mn: "Нууц үгээ SMS кодоор сэргээсэн",
          created_by: id,
          created_at: at,
        },
        t,
      );
      await t.commit();
    } catch (error) {
      await t.rollback();
      throw error;
    }
    return res
      .status(200)
      .json({ success: true, data: null, message: "Нууц үг шинэчлэгдлээ" });
  } catch (error) {
    console.log(error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

// --- Имэйл + нэг удаагийн код (OTP) ----------------------------------------
module.exports.emailOtpSend = async (req, res) => {
  const { email } = req.body;
  try {
    const result = await sendEmailOtp(email, "login");
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

// Имэйл + кодоор нэвтрэх. Бүртгэлгүй имэйл бол CUSTOMER эрхтэй шинэ хэрэглэгч үүсгэнэ.
module.exports.emailOtpLogin = async (req, res) => {
  let result = { success: false, data: null, message: "" };
  const { email, code, at } = req.body;
  try {
    let user = await users.findOne({
      where: { email, status: { [op.ne]: "deleted" } },
      attributes: ["id", "role", "status"],
      raw: true,
    });

    // Админ самбар нууц үгээр нэвтэрнэ
    if (user && user.role === roles.admin) {
      result.message = "Админ эрхтэй хэрэглэгч нууц үгээр нэвтэрнэ үү";
      return res.status(200).json(result);
    }
    if (user && user.status !== "active") {
      result.message = "Таны бүртгэл идэвхгүй байна";
      return res.status(200).json(result);
    }

    const verified = await verifyEmailOtp(email, "login", code);
    if (!verified.success) {
      result.message = verified.message;
      return res.status(200).json(result);
    }

    if (!user) {
      const created = await users.create({
        email,
        role: roles.customer,
        status: "active",
        created_at: at,
      });
      await saveLog({
        object_name: "users",
        object_id: created.id,
        log_action: "registered",
        log_action_mn: "Имэйл кодоор бүртгүүлсэн",
        created_by: created.id,
        created_at: at,
      });
      user = { id: created.id };
    }

    const { success, user: loggedUser, message } = await findUserData(user.id);
    if (!success) {
      result.message = message;
      return res.status(200).json(result);
    }
    authLogin(loggedUser, (token) => {
      result.success = true;
      result.data = { token, loggedUser };
      return res.status(200).json(result);
    });
  } catch (error) {
    console.log(error);
    result.message = typeof error === "string" ? error : "Алдаа";
    return res.status(200).json(result);
  }
};

// --- Имэйл солих: шинэ хаяг руу код илгээж, баталгаажуулсны дараа л солино ----
// Код хэрэглэгч бүрт тусдаа (purpose = "email:<id>"), өөр хэрэглэгчийн кодоор солигдохгүй.
const emailChangePurpose = (userId) => `email:${userId}`;

module.exports.emailChangeSend = async (req, res) => {
  const { email } = req.body;
  const { loggedUser } = req;
  try {
    const me = await users.findOne({
      where: { id: loggedUser?.id, status: "active" },
      attributes: ["id", "email"],
      raw: true,
    });
    if (!me)
      return res.status(200).json({
        success: false,
        data: null,
        message: "Хэрэглэгчийн мэдээлэл олдсонгүй",
      });
    if ((me.email || "").toLowerCase() === email)
      return res.status(200).json({
        success: false,
        data: null,
        message: "Одоогийн имэйлтэй ижил байна",
      });

    const result = await sendEmailOtp(email, emailChangePurpose(me.id));
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

module.exports.emailChangeVerify = async (req, res) => {
  let result = { success: false, data: null, message: "" };
  const { email, code, by, at } = req.body;
  const { loggedUser } = req;
  try {
    const verified = await verifyEmailOtp(
      email,
      emailChangePurpose(loggedUser?.id),
      code,
    );
    if (!verified.success) {
      result.message = verified.message;
      return res.status(200).json(result);
    }
    const t = await sequelize.transaction();
    try {
      // Давхардлыг алдаа болгохгүй - кодоор баталсан тул бусад бүртгэлээс хасна
      await releaseEmail(email, { userId: loggedUser.id }, t);
      await users.update(
        { email, updated_by: by, updated_at: at },
        { where: { id: loggedUser.id, status: "active" }, transaction: t },
      );
      await saveLog(
        {
          object_name: "users",
          object_id: loggedUser.id,
          log_action: "email_changed",
          log_action_mn: "Имэйл солисон",
          modify_data: JSON.stringify({ email }),
          created_by: by,
          created_at: at,
        },
        t,
      );
      await t.commit();
    } catch (error) {
      await t.rollback();
      throw error;
    }
    const { user } = await findUserData(loggedUser.id);
    result.success = true;
    result.data = user;
    result.message = "Имэйл баталгаажиж шинэчлэгдлээ";
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    result.message = typeof error === "string" ? error : "Алдаа";
    return res.status(200).json(result);
  }
};

// --- Утас баталгаажуулах: бүртгэлтэй дугаар руу код илгээж, кодоор баталгаажуулна ----
// ADMIN-аас бусад нь баталгаажуулаагүй бол phone_verify_deadline-ийн дараа устна (helper/phoneVerifyHelper.js)
module.exports.phoneVerifySend = async (req, res) => {
  try {
    const result = await sendPhoneVerify(
      users,
      "user-phone",
      req.loggedUser?.id,
    );
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

module.exports.phoneVerifyConfirm = async (req, res) => {
  const { code, at } = req.body;
  try {
    const { success, message } = await confirmPhoneVerify(
      users,
      "user-phone",
      req.loggedUser?.id,
      code,
      at,
    );
    const data = success ? (await findUserData(req.loggedUser.id)).user : null;
    return res.status(200).json({ success, data, message });
  } catch (error) {
    console.log(error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

// --- Утасны дугаар солих: шинэ дугаар руу SMS код илгээж, баталгаажуулсны дараа л солино ----
module.exports.phoneChangeSend = async (req, res) => {
  try {
    const result = await sendPhoneChange(
      users,
      "user-phone-new",
      req.loggedUser?.id,
      req.body.phonenumber,
    );
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

module.exports.phoneChangeVerify = async (req, res) => {
  const { phonenumber, code, at } = req.body;
  try {
    const { success, message } = await confirmPhoneChange(
      users,
      "user-phone-new",
      req.loggedUser?.id,
      phonenumber,
      code,
      at,
    );
    const data = success ? (await findUserData(req.loggedUser.id)).user : null;
    return res.status(200).json({ success, data, message });
  } catch (error) {
    console.log(error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

// Апп-аас өөрөө бүртгүүлэх (Хэрэглэгч эрхтэй)
module.exports.register = async (req, res) => {
  let result = { success: false, data: null, message: "Амжилттай" };

  const { phonenumber, firstname, lastname, email, password, at } = req.body;
  try {
    const user = await users.create({
      phonenumber,
      firstname,
      lastname,
      email,
      password,
      role: roles.customer,
      status: "active",
      created_at: at,
    });
    await saveLog({
      object_name: "users",
      object_id: user.id,
      log_action: "registered",
      log_action_mn: "Бүртгүүлсэн",
      created_by: user.id,
      created_at: at,
    });

    // Бүртгүүлсний дараа шууд нэвтэрсэн төлөвт оруулна
    const { user: loggedUser } = await findUserData(user.id);
    authLogin(loggedUser, (token) => {
      result.success = true;
      result.data = { token, loggedUser };
      return res.status(200).json(result);
    });
  } catch (error) {
    console.log(error);
    result.message = typeof error === "string" ? error : "Алдаа";
    return res.status(200).json(result);
  }
};

module.exports.logout = async (req, res) => {
  let result = { data: null, success: true, message: "" };
  console.log("logOut:", req.loggedUser.phonenumber + " logout system");
  return res.status(200).json(result);
};

module.exports.getUserData = async (req, res) => {
  let result = { success: true, loggedUser: null, message: "" };
  try {
    const { loggedUser } = req;
    if (loggedUser) {
      const { success, user, message } = await findUserData(loggedUser.id);
      result.success = success;
      result.loggedUser = user;
      result.message = message;
      if (!success || !user) return res.status(200).json(result);
      // Хандах бүрт шинэ 14 хоногийн токен өгнө: идэвхтэй хэрэглэгчийн нэвтрэлт сунгагдана
      authLogin(user, (token) => {
        result.token = token;
        return res.status(200).json(result);
      });
    } else {
      result.success = false;
      result.message = "Нэвтэрсэн хэрэглэгчийн мэдээлэл олдсонгүй";
      return res.status(401).json(result);
    }
  } catch (error) {
    console.log(error);
    result.success = false;
    result.message = "Алдаа";
    return res.status(200).json(result);
  }
};

module.exports.changePassword = async (req, res) => {
  let result = { success: true, data: null, message: "Амжилттай" };

  const t = await sequelize.transaction();
  try {
    const { loggedUser } = req;
    const { id, old_password, password, password_confirm, by, at } = req.body;
    // Админ эсэхийг токеноос шалгана (body-оос итгэхгүй)
    const isAdmin = loggedUser?.role === roles.admin;
    if (!isAdmin && id + "" !== loggedUser?.id + "") {
      await t.rollback();
      result.success = false;
      result.message = "Зөвхөн өөрийн нууц үгийг солих боломжтой";
      return res.status(200).json(result);
    }
    if (password.replace(/\s+/g, "") !== password_confirm.replace(/\s+/g, "")) {
      result.success = false;
      result.message = "Нууц үгийн давталт буруу байна";
      return res.status(200).json(result);
    }

    if (id && password) {
      let user = await users.findByPk(id, { raw: true });
      if (user) {
        if (user.status === "deleted") {
          result.success = false;
          result.message = "Идэвхигүй хэрэглэгч байна";
          return res.status(200).json(result);
        }

        // Өөрийн нууц үгийг зөвхөн имэйл кодоор (/password-change) солино; энд админ бусдынхыг л солино
        if (!isAdmin || id + "" === loggedUser?.id + "") {
          await t.rollback();
          result.success = false;
          result.message = "Нууц үгээ профайл хэсгээс имэйл кодоор солино уу";
          return res.status(200).json(result);
        }

        await users.update(
          { password, pass_changed_by: by, pass_changed_at: at },
          {
            where: { id, status: { [op.ne]: "deleted" } },
            individualHooks: true,
            transaction: t,
          },
        );
        await saveLog(
          {
            object_name: "users",
            object_id: id,
            log_action: "change_password",
            modify_data: JSON.stringify({ isAdmin }),
            created_by: by,
            created_at: at,
          },
          t,
        );

        await t.commit();
        result.success = true;
        return res.status(200).json(result);
      } else {
        await t.rollback();
        result.success = false;
        result.message = "Хэрэглэгчийн мэдээлэл олдсонгүй";
      }
    } else {
      await t.rollback();
      result.success = false;
      result.message = "Нууц үг солих мэдээлэл дутуу байна";
    }

    return res.status(200).json(result);
  } catch (error) {
    await t.rollback();
    console.log(error);
    result.success = false;
    result.message = "Алдаа";
    return res.status(200).json(result);
  }
};

// --- Өөрийн нууц үг солих: хуучин нууц үг зөв бол бүртгэлтэй имэйл рүү код илгээж, кодоор баталгаажсаны дараа солино ----
// Код хэрэглэгч бүрт тусдаа (purpose = "password:<id>").
const passwordChangePurpose = (userId) => `password:${userId}`;

// "bataa@gmail.com" → "b***a@gmail.com"
const maskEmail = (email) => {
  const [local, domain] = String(email).split("@");
  if (!domain) return email;
  return `${local.length <= 2 ? local[0] : local[0] + "***" + local.slice(-1)}@${domain}`;
};

// Давталт, хуучин нууц үгийг шалгаад хэрэглэгчийг буцаана; алдаатай бол { message }
const checkPasswordChange = async (
  loggedUser,
  { old_password, password, password_confirm },
) => {
  if (password.replace(/\s+/g, "") !== password_confirm.replace(/\s+/g, ""))
    return { message: "Нууц үгийн давталт буруу байна" };
  const me = await users.findOne({
    where: { id: loggedUser?.id, status: "active" },
    attributes: ["id", "email", "password"],
    raw: true,
  });
  if (!me) return { message: "Хэрэглэгчийн мэдээлэл олдсонгүй" };
  if (!me.email)
    return { message: "Эхлээд профайлдаа имэйл хаягаа баталгаажуулж нэмнэ үү" };
  const current = me.password
    ? me.password.toString().replace(/^\$2y/, "$2a")
    : "";
  if (!current || !(await bcrypt.compare(old_password, current)))
    return { message: "Одоогийн нууц үг буруу байна" };
  if (await bcrypt.compare(password, current))
    return { message: "Шинэ нууц үг одоогийнхоос өөр байна" };
  return { me };
};

module.exports.passwordChangeSend = async (req, res) => {
  try {
    const { me, message } = await checkPasswordChange(req.loggedUser, req.body);
    if (!me)
      return res.status(200).json({ success: false, data: null, message });
    const result = await sendEmailOtp(me.email, passwordChangePurpose(me.id));
    // Аль хаяг руу явсныг харуулахад (жишээ нь b***a@gmail.com)
    result.data = { ...result.data, email: maskEmail(me.email) };
    return res.status(200).json(result);
  } catch (error) {
    console.log(error);
    return res
      .status(200)
      .json({ success: false, data: null, message: "Код илгээж чадсангүй" });
  }
};

module.exports.passwordChangeVerify = async (req, res) => {
  const { password, code, by, at } = req.body;
  try {
    const { me, message } = await checkPasswordChange(req.loggedUser, req.body);
    if (!me)
      return res.status(200).json({ success: false, data: null, message });
    const verified = await verifyEmailOtp(
      me.email,
      passwordChangePurpose(me.id),
      code,
    );
    if (!verified.success)
      return res
        .status(200)
        .json({ success: false, data: null, message: verified.message });

    const t = await sequelize.transaction();
    try {
      await users.update(
        { password, pass_changed_by: by, pass_changed_at: at },
        {
          where: { id: me.id, status: "active" },
          individualHooks: true,
          transaction: t,
        },
      );
      await saveLog(
        {
          object_name: "users",
          object_id: me.id,
          log_action: "change_password",
          log_action_mn: "Нууц үгээ имэйл кодоор сольсон",
          created_by: by,
          created_at: at,
        },
        t,
      );
      await t.commit();
    } catch (error) {
      await t.rollback();
      throw error;
    }
    return res
      .status(200)
      .json({ success: true, data: null, message: "Нууц үг солигдлоо" });
  } catch (error) {
    console.log(error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

const findUserData = async (id) => {
  const user = await users.findOne({
    where: { id, status: { [op.ne]: "deleted" } },
    attributes: { exclude: ["password", "forgot_pass_token"] },
    raw: true,
  });
  if (user === null)
    return { success: false, message: "Хэрэглэгчийн мэдээлэл олдсонгүй" };
  return { success: true, user, message: "" };
};
