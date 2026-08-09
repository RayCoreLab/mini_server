const express = require("express");
const { Op } = require("sequelize");
const { FocusActivity, FocusDaySlot } = require("../db");

const router = express.Router();

const SCHEMA_VERSION = 1;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_KEY_RE = /^(?:[0-9]|1[0-9]|2[0-3])$/;

function requireOpenid(req, res) {
  const openid = req.headers["x-wx-openid"];
  if (!openid) {
    res.status(401).send({
      code: -1,
      error: "未获取到微信身份，请通过小程序访问",
    });
    return null;
  }
  return openid;
}

function toActivityPlain(doc) {
  if (!doc) return null;
  const data = typeof doc.toJSON === "function" ? doc.toJSON() : doc;
  return {
    _id: data._id,
    openid: data.openid,
    items: data.items,
    updatedAt: Number(data.updatedAt),
    schemaVersion: data.schemaVersion,
  };
}

function toSlotPlain(row) {
  const data = typeof row.toJSON === "function" ? row.toJSON() : row;
  return {
    _id: data._id,
    openid: data.openid,
    date: data.date,
    hour: Number(data.hour),
    activityId: data.activityId,
    updatedAt: Number(data.updatedAt),
    schemaVersion: data.schemaVersion,
  };
}

function buildDayDoc(date, rows) {
  if (!rows || rows.length === 0) return null;
  const slots = {};
  let updatedAt = 0;
  let openid = null;
  for (const row of rows) {
    const plain = toSlotPlain(row);
    if (!openid) openid = plain.openid;
    slots[String(plain.hour)] = plain.activityId;
    if (plain.updatedAt > updatedAt) updatedAt = plain.updatedAt;
  }
  return {
    date,
    openid,
    slots,
    updatedAt,
    schemaVersion: SCHEMA_VERSION,
  };
}

function isPositiveMs(value) {
  return Number.isFinite(value) && value > 0;
}

function validateActivityItem(item) {
  if (!item || typeof item !== "object") {
    return "items 元素必须是对象";
  }
  if (typeof item.id !== "string" || !item.id) {
    return "items[].id 必填且为非空字符串";
  }
  if (typeof item.name !== "string" || !item.name) {
    return "items[].name 必填且为非空字符串";
  }
  if (typeof item.color !== "string" || !item.color) {
    return "items[].color 必填且为非空字符串";
  }
  if (typeof item.deleted !== "boolean") {
    return "items[].deleted 必填且为 boolean";
  }
  if (!isPositiveMs(item.createdAt)) {
    return "items[].createdAt 必填且为毫秒时间戳";
  }
  if (!isPositiveMs(item.updatedAt)) {
    return "items[].updatedAt 必填且为毫秒时间戳";
  }
  return null;
}

function normalizeItems(items) {
  if (!Array.isArray(items)) {
    return { error: "items 必须是数组" };
  }
  const normalized = [];
  for (const item of items) {
    const err = validateActivityItem(item);
    if (err) return { error: err };
    normalized.push({
      id: item.id,
      name: item.name,
      color: item.color,
      deleted: item.deleted,
      createdAt: Number(item.createdAt),
      updatedAt: Number(item.updatedAt),
    });
  }
  return { items: normalized };
}

function normalizeSlots(slots) {
  if (!slots || typeof slots !== "object" || Array.isArray(slots)) {
    return { error: "slots 必须是对象" };
  }
  const normalized = {};
  for (const [key, value] of Object.entries(slots)) {
    if (value === null || value === undefined) continue;
    if (!HOUR_KEY_RE.test(key)) {
      return { error: `非法时段 key: ${key}，应为 0-23` };
    }
    if (typeof value !== "string" || !value) {
      return { error: `时段 ${key} 的值必须是非空 activityId 字符串` };
    }
    normalized[Number(key)] = value;
  }
  return { slots: normalized };
}

/**
 * 拉取当前用户事项 + 指定日期的时段
 * body: { dates?: string[] }
 */
router.post("/pull", async (req, res) => {
  const openid = requireOpenid(req, res);
  if (!openid) return;

  const dates = req.body?.dates;
  if (dates !== undefined && !Array.isArray(dates)) {
    return res.status(400).send({ code: -1, error: "dates 必须是字符串数组" });
  }

  const keys = Array.isArray(dates)
    ? [...new Set(dates.filter((d) => typeof d === "string" && DATE_RE.test(d)))]
    : [];

  const activity = await FocusActivity.findByPk(openid);

  const days = {};
  if (keys.length > 0) {
    const rows = await FocusDaySlot.findAll({
      where: { openid, date: { [Op.in]: keys } },
      order: [
        ["date", "ASC"],
        ["hour", "ASC"],
      ],
    });
    const byDate = new Map();
    for (const row of rows) {
      if (!byDate.has(row.date)) byDate.set(row.date, []);
      byDate.get(row.date).push(row);
    }
    for (const date of keys) {
      days[date] = buildDayDoc(date, byDate.get(date) || []);
    }
  }

  res.send({
    code: 0,
    data: {
      activities: toActivityPlain(activity),
      days,
    },
  });
});

/**
 * 整表替换事项列表（LWW：仅当 client.updatedAt > server.updatedAt 时写入）
 * body: { items, updatedAt, schemaVersion? }
 */
router.post("/upsertActivities", async (req, res) => {
  const openid = requireOpenid(req, res);
  if (!openid) return;

  const { items, updatedAt, schemaVersion = SCHEMA_VERSION } = req.body || {};
  if (!isPositiveMs(updatedAt)) {
    return res.status(400).send({ code: -1, error: "updatedAt 必填且为毫秒时间戳" });
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    return res.status(400).send({
      code: -1,
      error: `schemaVersion 当前仅支持 ${SCHEMA_VERSION}`,
    });
  }

  const normalized = normalizeItems(items);
  if (normalized.error) {
    return res.status(400).send({ code: -1, error: normalized.error });
  }

  const existing = await FocusActivity.findByPk(openid);
  const clientUpdatedAt = Number(updatedAt);

  if (existing && clientUpdatedAt <= Number(existing.updatedAt)) {
    return res.send({
      code: 0,
      data: {
        accepted: false,
        reason: "lww_reject",
        activities: toActivityPlain(existing),
      },
    });
  }

  const payload = {
    _id: openid,
    openid,
    items: normalized.items,
    updatedAt: clientUpdatedAt,
    schemaVersion: SCHEMA_VERSION,
  };

  let saved;
  if (existing) {
    await existing.update(payload);
    saved = existing;
  } else {
    saved = await FocusActivity.create(payload);
  }

  res.send({
    code: 0,
    data: {
      accepted: true,
      activities: toActivityPlain(saved),
    },
  });
});

/**
 * 按 date 整日替换 slots（LWW：与该日已有时段的 max(updatedAt) 比较）
 * body: { date, slots, updatedAt, schemaVersion? }
 * 清空某日时传 slots: {}
 */
router.post("/upsertDay", async (req, res) => {
  const openid = requireOpenid(req, res);
  if (!openid) return;

  const { date, slots, updatedAt, schemaVersion = SCHEMA_VERSION } = req.body || {};
  if (typeof date !== "string" || !DATE_RE.test(date)) {
    return res.status(400).send({
      code: -1,
      error: "date 必填，格式为 YYYY-MM-DD",
    });
  }
  if (!isPositiveMs(updatedAt)) {
    return res.status(400).send({ code: -1, error: "updatedAt 必填且为毫秒时间戳" });
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    return res.status(400).send({
      code: -1,
      error: `schemaVersion 当前仅支持 ${SCHEMA_VERSION}`,
    });
  }

  const normalized = normalizeSlots(slots);
  if (normalized.error) {
    return res.status(400).send({ code: -1, error: normalized.error });
  }

  const existingRows = await FocusDaySlot.findAll({
    where: { openid, date },
    order: [["hour", "ASC"]],
  });
  const clientUpdatedAt = Number(updatedAt);
  const serverUpdatedAt = existingRows.reduce(
    (max, row) => Math.max(max, Number(row.updatedAt)),
    0
  );

  if (existingRows.length > 0 && clientUpdatedAt <= serverUpdatedAt) {
    return res.send({
      code: 0,
      data: {
        accepted: false,
        reason: "lww_reject",
        day: buildDayDoc(date, existingRows),
      },
    });
  }

  const keepHours = new Set(Object.keys(normalized.slots).map(Number));
  const savedRows = await FocusDaySlot.sequelize.transaction(async (t) => {
    const toDeleteIds = existingRows
      .filter((row) => !keepHours.has(Number(row.hour)))
      .map((row) => row._id);
    if (toDeleteIds.length > 0) {
      await FocusDaySlot.destroy({
        where: { _id: toDeleteIds },
        transaction: t,
      });
    }

    const byHour = new Map(existingRows.map((row) => [Number(row.hour), row]));
    const rows = [];
    for (const [hour, activityId] of Object.entries(normalized.slots)) {
      const hourNum = Number(hour);
      const payload = {
        _id: `${openid}_${date}_h${hourNum}`,
        openid,
        date,
        hour: hourNum,
        activityId,
        updatedAt: clientUpdatedAt,
        schemaVersion: SCHEMA_VERSION,
      };
      const existing = byHour.get(hourNum);
      if (existing) {
        await existing.update(payload, { transaction: t });
        rows.push(existing);
      } else {
        rows.push(await FocusDaySlot.create(payload, { transaction: t }));
      }
    }
    rows.sort((a, b) => Number(a.hour) - Number(b.hour));
    return rows;
  });

  res.send({
    code: 0,
    data: {
      accepted: true,
      day: buildDayDoc(date, savedRows),
    },
  });
});

module.exports = router;
