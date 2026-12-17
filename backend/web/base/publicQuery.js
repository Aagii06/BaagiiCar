const config = require("./config/index");

// Нийтийн хүсэлт зөвхөн тухайн хүснэгтийн нээлттэй талбараар шүүж, эрэмбэлж, сонгоно.
// Нуусан талбарыг (config-ийн privateFields) болон холбоост хүснэгтийг ("createdBy.password") хориглоно:
// хариунд гараагүй ч шүүлтээр нь утгыг таах боломжтой.
const publicFields = (target) => {
  const item = Object.hasOwn(config.targets, target)
    ? config.targets[target]
    : null;
  if (!item) return [];
  const hidden = item.privateFields || [];
  return Object.keys(item.model.rawAttributes).filter(
    (field) => !hidden.includes(field),
  );
};

const parse = (value) => {
  try {
    return JSON.parse(value);
  } catch (error) {
    return null;
  }
};

// utils/modelHelper.js-ийн getFilter-тэй ижил бүтэц: [талбар, үйлдэл, утга] эсвэл [[...], "and" | "or", [...]]
const filterFields = (filter) => {
  if (!Array.isArray(filter) || !filter.length) return [];
  if (!Array.isArray(filter[0])) return [filter[0]];
  return filter.filter((_, i) => i % 2 === 0).flatMap(filterFields);
};

const sortFields = (sort) =>
  Array.isArray(sort)
    ? sort.filter((s) => s?.selector).map((s) => s.selector)
    : [];

module.exports = (req, res, next) => {
  const allowed = publicFields(req.params.target);
  const used = [
    ...filterFields(parse(req.query.filter)),
    ...sortFields(parse(req.query.sort)),
  ];
  if (used.some((field) => !allowed.includes(field)))
    return res.status(200).json({
      success: false,
      data: { rows: [], count: 0 },
      message: "Шүүлтийн талбар буруу байна",
    });
  next();
};

// middleware/base.js-ийн дараа: ?select=[...]-аар хүссэн ч зөвхөн нээлттэй талбарууд гарна
module.exports.select = (req, res, next) => {
  const allowed = publicFields(req.params.target);
  const requested = Array.isArray(req.select)
    ? req.select.filter((field) => allowed.includes(field))
    : [];
  req.select = requested.length ? requested : allowed;
  next();
};
