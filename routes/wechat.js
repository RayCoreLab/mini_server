const express = require("express");
const { WxUser } = require("../db");

const router = express.Router();

// 小程序调用，获取微信 Open ID
router.get("/wx_openid", async (req, res) => {
  if (req.headers["x-wx-source"]) {
    res.send(req.headers["x-wx-openid"]);
  }
});

// 小程序登录：根据云托管注入的 openid 创建或更新用户
router.post("/login", async (req, res) => {
  const openid = req.headers["x-wx-openid"];
  if (!openid) {
    return res.status(401).send({
      code: -1,
      error: "未获取到微信身份，请通过小程序访问",
    });
  }

  const { nickname, avatarUrl, phone, unionid } = req.body || {};
  const now = new Date();

  const [user] = await WxUser.findOrCreate({
    where: { openid },
    defaults: {
      openid,
      unionid: unionid || null,
      nickname: nickname || null,
      avatarUrl: avatarUrl || null,
      phone: phone || null,
      lastLoginAt: now,
    },
  });

  const updates = { lastLoginAt: now };
  if (unionid !== undefined) updates.unionid = unionid;
  if (nickname !== undefined) updates.nickname = nickname;
  if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl;
  if (phone !== undefined) updates.phone = phone;

  await user.update(updates);

  res.send({
    code: 0,
    data: user,
  });
});

module.exports = router;
