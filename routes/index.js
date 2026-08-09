const express = require("express");
const countRouter = require("./count");
const wechatRouter = require("./wechat");
const focusRouter = require("./focus");

const router = express.Router();

router.use("/count", countRouter);
router.use("/focus", focusRouter);
router.use("/", wechatRouter);

module.exports = router;
