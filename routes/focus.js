const express = require("express");
const { FocusActivity, FocusWeekCell } = require("../db");

const router = express.Router();

const SCHEMA_VERSION = 1;
const WEEK_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CELL_KEY_RE = /^d([0-6])-h([0-9]|1[0-9]|2[0-3])$/;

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

function toPlain(doc) {
  if (!doc) return null;
  const data = typeof doc.toJSON === "function" ? doc.toJSON() : doc;
  return {
    _id: data._id,
    openid: data.openid,
    ...(data.weekKey !== undefined ? { weekKey: data.weekKey } : {}),
    ...(data.items !== undefined ? { items: data.items } : {}),
    ...(data.cells !== undefined ? { cells: data.cells } : {}),
    updatedAt: Number(data.updatedAt),
    schemaVersion: data.schemaVersion,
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

function normalizeCells(cells) {
  if (!cells || typeof cells !== "object" || Array.isArray(cells)) {
    return { error: "cells 必须是对象" };
  }
  const normalized = {};
  for (const [key, value] of Object.entries(cells)) {
    if (value === null || value === undefined) continue;
    if (!CELL_KEY_RE.test(key)) {
      return { error: `非法格子 key: ${key}，应为 d{0-6}-h{0-23}` };
    }
    if (typeof value !== "string" || !value) {
      return { error: `格子 ${key} 的值必须是非空 activityId 字符串` };
    }
    normalized[key] = value;
  }
  return { cells: normalized };
}

/**
 * 拉取当前用户事项 + 指定周的格子
 * body: { weekKeys?: string[] }
 */
router.post("/pull", async (req, res) => {
  const openid = requireOpenid(req, res);
  if (!openid) return;

  const weekKeys = req.body?.weekKeys;
  if (weekKeys !== undefined && !Array.isArray(weekKeys)) {
    return res.status(400).send({ code: -1, error: "weekKeys 必须是字符串数组" });
  }

  const keys = Array.isArray(weekKeys)
    ? [...new Set(weekKeys.filter((k) => typeof k === "string" && WEEK_KEY_RE.test(k)))]
    : [];

  const activity = await FocusActivity.findByPk(openid);

  const weeks = {};
  if (keys.length > 0) {
    const ids = keys.map((weekKey) => `${openid}_${weekKey}`);
    const rows = await FocusWeekCell.findAll({
      where: { _id: ids, openid },
    });
    const byWeekKey = new Map(rows.map((row) => [row.weekKey, row]));
    for (const weekKey of keys) {
      weeks[weekKey] = toPlain(byWeekKey.get(weekKey) || null);
    }
  }

  res.send({
    code: 0,
    data: {
      activities: toPlain(activity),
      weeks,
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
        activities: toPlain(existing),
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
      activities: toPlain(saved),
    },
  });
});

/**
 * 按 weekKey upsert 整周 cells（LWW）
 * body: { weekKey, cells, updatedAt, schemaVersion? }
 */
router.post("/upsertWeek", async (req, res) => {
  const openid = requireOpenid(req, res);
  if (!openid) return;

  const { weekKey, cells, updatedAt, schemaVersion = SCHEMA_VERSION } = req.body || {};
  if (typeof weekKey !== "string" || !WEEK_KEY_RE.test(weekKey)) {
    return res.status(400).send({
      code: -1,
      error: "weekKey 必填，格式为 YYYY-MM-DD（周一）",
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

  const normalized = normalizeCells(cells);
  if (normalized.error) {
    return res.status(400).send({ code: -1, error: normalized.error });
  }

  const docId = `${openid}_${weekKey}`;
  const existing = await FocusWeekCell.findByPk(docId);
  const clientUpdatedAt = Number(updatedAt);

  if (existing) {
    if (existing.openid !== openid) {
      return res.status(403).send({ code: -1, error: "无权操作该文档" });
    }
    if (clientUpdatedAt <= Number(existing.updatedAt)) {
      return res.send({
        code: 0,
        data: {
          accepted: false,
          reason: "lww_reject",
          week: toPlain(existing),
        },
      });
    }
  }

  const payload = {
    _id: docId,
    openid,
    weekKey,
    cells: normalized.cells,
    updatedAt: clientUpdatedAt,
    schemaVersion: SCHEMA_VERSION,
  };

  let saved;
  if (existing) {
    await existing.update(payload);
    saved = existing;
  } else {
    saved = await FocusWeekCell.create(payload);
  }

  res.send({
    code: 0,
    data: {
      accepted: true,
      week: toPlain(saved),
    },
  });
});

module.exports = router;
