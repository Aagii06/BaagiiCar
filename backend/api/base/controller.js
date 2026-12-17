const config = require("./config");

const { sequelize, op } = require("../../models");

const { saveLog } = require("../../utils/logHelper");

const { getSelect } = require("../../utils/modelHelper");

exports.list = async (req, res) => {
  const { target } = req.params;
  const { limit, offset, where, select, order, group } = req;
  const model = config.targets[target] ? config.targets[target].model : null;

  try {
    if (model) {
      let modelSelect = {};
      getSelect(select, model, modelSelect);
      const { rows, count } = await model.findAndCountAll({
        ...modelSelect,
        limit,
        offset,
        where,
        order: order ? order : [],
        logging: (q) => console.log(q),
      });

      return res.status(200).json({
        message: "Амжилттай",
        success: true,
        data: { rows, count },
      });
    } else {
      return res.status(200).json({
        success: false,
        data: { rows: [], count: 0 },
        message: "Хүснэгт олдсонгүй",
      });
    }
  } catch (error) {
    console.log("listError:", error);
    return res.status(200).json({
      success: false,
      data: { rows: [], count: 0 },
      message: "Алдаа",
    });
  }
};

exports.lookup = async (req, res) => {
  const { target } = req.params;
  const { limit, offset, where, select, order } = req;
  const model = config.targets[target] ? config.targets[target].model : null;
  try {
    if (model) {
      let modelSelect = {};
      getSelect(select, model, modelSelect);
      const { rows, count } = await model.findAndCountAll({
        ...modelSelect,
        limit,
        offset,
        where,
        order: order ? order : [],
        logging: (q) => console.log(q),
      });

      return res
        .status(200)
        .json({ message: "", success: true, data: { rows, count } });
    } else {
      return res.status(200).json({
        message: "Хүснэгт олдсонгүй",
        success: false,
        data: null,
      });
    }
  } catch (error) {
    console.log("lookUpError:", error);
    return res.status(200).json({ success: false, message: "Алдаа" });
  }
};

exports.show = async (req, res) => {
  const { target, id } = req.params;
  const { select } = req;
  const model = config.targets[target] ? config.targets[target].model : null;
  try {
    if (model) {
      let modelSelect = {};
      getSelect(select, model, modelSelect);
      const data = await model.findOne({
        ...modelSelect,
        where: { [model.primaryKeyAttribute]: id },
      });
      return res.status(200).json({
        message: "Амжилттай",
        success: true,
        data: data,
      });
    } else {
      return res.status(200).json({
        message: "Хүснэгт олдсонгүй",
        success: false,
        data: null,
      });
    }
  } catch (error) {
    console.log("showError:", error);
    return res.status(200).json({ success: false, message: "Алдаа" });
  }
};

exports.create = async (req, res) => {
  const { by, at, phone_verified_at, phone_verify_deadline, ...body } =
    req.body; // баталгаажуулалт зөвхөн /phone-verify-ээр
  const { target } = req.params;
  const model = config.targets[target] ? config.targets[target].model : null;

  const t = await sequelize.transaction();
  try {
    if (model) {
      const item = await model
        .create({ ...body, created_by: by, created_at: at }, { transaction: t })
        .then(
          async (item) =>
            await model.findByPk(item.id, {
              attributes: { exclude: ["password"] },
              raw: true,
              transaction: t,
            }),
        );

      await saveLog(
        {
          object_name: target,
          object_id: item.id,
          log_action: "created",
          log_action_mn: "Үүсгэсэн",
          modify_data: JSON.stringify(body),
          created_by: by,
          created_at: at,
        },
        t,
      );

      await t.commit();
      return res.status(200).json({
        message: "Амжилттай",
        success: true,
        data: item,
      });
    } else {
      await t.rollback();
      return res.status(200).json({
        message: "Хүснэгт олдсонгүй",
        success: false,
        data: null,
      });
    }
  } catch (error) {
    await t.rollback();
    console.log("createError:", error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

exports.update = async (req, res) => {
  const { id, target } = req.params;
  const { by, at, phone_verified_at, phone_verify_deadline, ...body } =
    req.body; // баталгаажуулалт зөвхөн /phone-verify-ээр

  const t = await sequelize.transaction();
  try {
    const model = config.targets[target] ? config.targets[target].model : null;
    if (model) {
      const updateRow = await model.findByPk(id, {
        attributes: { exclude: ["password"] },
        raw: true,
      });
      const modifyData = Object.assign({}, body.modifyData);
      delete body.modifyData;
      await model.update(
        { ...body, updated_by: by, updated_at: at },
        { where: { id }, transaction: t, individualHooks: true },
      );
      await saveLog(
        {
          object_name: target,
          object_id: id,
          log_action: "updated",
          log_action_mn: "Шинэчилсэн",
          modify_data: JSON.stringify(modifyData),
          created_by: by,
          created_at: at,
        },
        t,
      );

      await t.commit();
      return res.status(200).json({
        message: "Амжилттай",
        success: true,
        data: updateRow,
      });
    } else {
      await t.rollback();
      return res.status(200).json({
        message: "Хүснэгт олдсонгүй",
        success: false,
        data: null,
      });
    }
  } catch (error) {
    await t.rollback();
    console.log("updateError:", error);
    return res.status(200).json({
      success: false,
      data: null,
      message: typeof error === "string" ? error : "Алдаа",
    });
  }
};

exports.destroy = async (req, res) => {
  const { target } = req.params;
  const { ids, by, at } = req.body;
  const model = config.targets[target] ? config.targets[target].model : null;

  const t = await sequelize.transaction();
  try {
    if (model && Array.isArray(ids)) {
      const deleteRows = await model.findAll({
        where: { id: ids },
        attributes: ["id", "status"],
        raw: true,
      });
      if (deleteRows) {
        const blockedStatuses = model.blockDeleteStatuses || [];
        const skippedIds = [];

        for (let i = 0; i < ids.length; i++) {
          let id = ids[i];
          const row = deleteRows.find((s) => s.id + "" === id + "");

          if (row && blockedStatuses.includes(row.status)) {
            if (ids.length === 1) {
              await t.rollback();
              return res.status(200).json({
                message: `"${row.status}" төлөвтэй байгаа тул устгах боломжгүй`,
                success: false,
                data: { id },
              });
            }
            skippedIds.push(id);
            continue;
          }

          if (model.softDelete) {
            await model.update(
              { deleted_by: by, deleted_at: at, status: "deleted" },
              {
                where: { id, status: { [op.ne]: "deleted" } },
                transaction: t,
                individualHooks: true,
              },
            );
          } else {
            await model.destroy({
              where: { id },
              transaction: t,
              individualHooks: true,
            });
          }
          await saveLog(
            {
              object_name: target,
              object_id: id,
              log_action: "deleted",
              log_action_mn: "Устгасан",
              created_by: by,
              created_at: at,
            },
            t,
          );
        }

        await t.commit();
        return res.status(200).json({
          message: "Амжилттай",
          success: true,
          data: { ids, skippedIds },
        });
      } else {
        await t.rollback();
        return res.status(200).json({
          message: "Устгах мэдээлэл олдсонгүй",
          success: true,
          data: { ids },
        });
      }
    } else {
      await t.rollback();
      return res
        .status(200)
        .json({ message: "Хүснэгт олдсонгүй", success: false, data: null });
    }
  } catch (error) {
    await t.rollback();
    console.log("destroyError:", error);
    return res.status(200).json({ success: false, message: "Алдаа" });
  }
};
