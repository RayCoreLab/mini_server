const { Sequelize, DataTypes } = require("sequelize");

// 从环境变量中读取数据库配置
const { MYSQL_USERNAME, MYSQL_PASSWORD, MYSQL_ADDRESS = "" } = process.env;

const [host, port] = MYSQL_ADDRESS.split(":");

const sequelize = new Sequelize("nodejs_demo", MYSQL_USERNAME, MYSQL_PASSWORD, {
  host,
  port,
  dialect: "mysql" /* one of 'mysql' | 'mariadb' | 'postgres' | 'mssql' */,
});

// 定义数据模型
const Counter = sequelize.define("Counter", {
  count: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
});

// 微信小程序用户表
const WxUser = sequelize.define(
  "WxUser",
  {
    openid: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
      comment: "小程序用户唯一标识",
    },
    unionid: {
      type: DataTypes.STRING(64),
      allowNull: true,
      comment: "开放平台统一标识，未绑定可为 null",
    },
    nickname: {
      type: DataTypes.STRING(64),
      allowNull: true,
      comment: "昵称",
    },
    avatarUrl: {
      type: DataTypes.STRING(512),
      allowNull: true,
      comment: "头像 URL",
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: true,
      comment: "手机号（授权后写入）",
    },
    lastLoginAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: "最近登录时间",
    },
  },
  {
    tableName: "wx_users",
    timestamps: true,
  }
);

// 专注力事项列表（一用户一行，主键 = openid）
const FocusActivity = sequelize.define(
  "FocusActivity",
  {
    _id: {
      type: DataTypes.STRING(64),
      primaryKey: true,
      comment: "等于 openid",
    },
    openid: {
      type: DataTypes.STRING(64),
      allowNull: false,
      comment: "与 _id 相同",
    },
    items: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: [],
      comment: "事项数组（含软删除）",
    },
    updatedAt: {
      type: DataTypes.BIGINT,
      allowNull: false,
      comment: "文档级修订时间（ms），用于 LWW",
    },
    schemaVersion: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      comment: "协议版本",
    },
  },
  {
    tableName: "focus_activities",
    timestamps: false,
  }
);

// 专注力周格子（一用户 × 一周一行）
const FocusWeekCell = sequelize.define(
  "FocusWeekCell",
  {
    _id: {
      type: DataTypes.STRING(96),
      primaryKey: true,
      comment: "${openid}_${weekKey}",
    },
    openid: {
      type: DataTypes.STRING(64),
      allowNull: false,
      comment: "用户身份",
    },
    weekKey: {
      type: DataTypes.STRING(10),
      allowNull: false,
      comment: "该周周一日期 YYYY-MM-DD",
    },
    cells: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: {},
      comment: "稀疏格子 map，key=d{day}-h{hour}",
    },
    updatedAt: {
      type: DataTypes.BIGINT,
      allowNull: false,
      comment: "该周文档修订时间（ms），用于 LWW",
    },
    schemaVersion: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      comment: "协议版本",
    },
  },
  {
    tableName: "focus_week_cells",
    timestamps: false,
  }
);

// 数据库初始化方法
async function init() {
  await Counter.sync({ alter: true });
  await WxUser.sync({ alter: true });
  await FocusActivity.sync({ alter: true });
  await FocusWeekCell.sync({ alter: true });
}

// 导出初始化方法和模型
module.exports = {
  init,
  Counter,
  WxUser,
  FocusActivity,
  FocusWeekCell,
};
