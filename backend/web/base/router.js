const express = require("express");
const router = express.Router();

const { list, lookup, show } = require("./controller");

const baseList = require("../../middleware/base").list;
const baseShow = require("../../middleware/base").show;

const config = require("./config/index");
const publicQuery = require("./publicQuery");

// Нэвтрэлтгүй тул ЗӨВХӨН УНШИНА. Үүсгэх, засах, устгах замыг энд нэмж болохгүй (админых /api/base).
// config дотор байгаа хүснэгт бүр интернэтэд нээлттэй болохыг анхаарна уу.
router
  .route("/:target/lookup")
  .get(
    publicQuery,
    baseList,
    publicQuery.select,
    config.middleware("lookup"),
    lookup,
  );

router
  .route("/:target")
  .get(
    publicQuery,
    baseList,
    publicQuery.select,
    config.middleware("list"),
    list,
  );

router
  .route("/:target/:id")
  .get(baseShow, publicQuery.select, config.middleware("show"), show);

module.exports = router;
