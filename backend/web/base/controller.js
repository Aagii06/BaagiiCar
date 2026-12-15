const config = require("./config");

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
