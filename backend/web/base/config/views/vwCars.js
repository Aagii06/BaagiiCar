const { vwCars, cars, op } = require("../../../../models");
const { nonPublicCarStatuses } = require("../../../../config/constants");
const { countCarView } = require("../../../../helper/carViewHelper");

// Олон нийтэд устгагдсан, батлагдаагүй, нуусан зар харагдахгүй
const hidden = nonPublicCarStatuses;

// Арлын дугаар (VIN), autobox-ын мэдээлэл (улсын дугаартай) баазад хадгалагдах ч олон нийтэд буцаагдахгүй.
const privateFields = ["vin", "autobox_data", "reject_reason", "rejected_at"];

const list = (req, res, next) => {
  req.where.push({ status: { [op.notIn]: hidden } });
  next();
};

const lookup = list;

// Дэлгэрэнгүй үзэхэд үзсэн тоог нэмнэ (нэг хүн 6 цагт нэг л удаа, helper/carViewHelper.js)
const show = async (req, res, next) => {
  const { id } = req.params;
  const car = await cars.findOne({
    where: { id, status: { [op.notIn]: hidden } },
    attributes: ["id"],
  });
  if (!car)
    return res.status(200).json({
      success: false,
      data: null,
      message: "Зарын мэдээлэл олдсонгүй",
    });
  // Тоолж чадаагүй ч зарыг харуулна
  await countCarView(req, car.id, "view").catch(console.log);
  next();
};

module.exports = {
  model: vwCars,
  privateFields,
  middleware: { show, list, lookup },
};
