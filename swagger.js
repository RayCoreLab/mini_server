module.exports = {
  openapi: "3.0.0",
  info: {
    title: "mini-server API",
    version: "1.0.0",
    description: "微信云托管 Express 服务 API 文档",
  },
  servers: [
    {
      url: "/",
      description: "当前服务",
    },
  ],
  tags: [
    { name: "Count", description: "计数器相关接口" },
    { name: "WeChat", description: "微信小程序相关接口" },
    { name: "Focus", description: "专注力事项与周格子同步" },
  ],
  paths: {
    "/api/count": {
      get: {
        tags: ["Count"],
        summary: "获取当前计数",
        responses: {
          200: {
            description: "成功",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/CountResponse",
                },
                example: {
                  code: 0,
                  data: 42,
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["Count"],
        summary: "更新计数",
        description: "自增或清零计数",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/CountUpdateRequest",
              },
              examples: {
                inc: {
                  summary: "计数加一",
                  value: { action: "inc" },
                },
                clear: {
                  summary: "计数清零",
                  value: { action: "clear" },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "成功",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/CountResponse",
                },
                example: {
                  code: 0,
                  data: 43,
                },
              },
            },
          },
        },
      },
    },
    "/api/wx_openid": {
      get: {
        tags: ["WeChat"],
        summary: "获取微信 OpenID",
        description:
          "需通过微信云托管访问；依赖请求头 x-wx-source / x-wx-openid",
        parameters: [
          {
            $ref: "#/components/parameters/XWxSource",
          },
          {
            $ref: "#/components/parameters/XWxOpenid",
          },
        ],
        responses: {
          200: {
            description: "返回 openid 字符串",
            content: {
              "text/plain": {
                schema: {
                  type: "string",
                  example: "oXXXX-openid-example",
                },
              },
            },
          },
        },
      },
    },
    "/api/login": {
      post: {
        tags: ["WeChat"],
        summary: "小程序登录",
        description:
          "根据云托管注入的 x-wx-openid 创建或更新用户，并刷新 lastLoginAt",
        parameters: [
          {
            $ref: "#/components/parameters/XWxOpenid",
          },
        ],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/LoginRequest",
              },
            },
          },
        },
        responses: {
          200: {
            description: "登录成功",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/LoginResponse",
                },
              },
            },
          },
          401: {
            description: "未获取到微信身份",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
                example: {
                  code: -1,
                  error: "未获取到微信身份，请通过小程序访问",
                },
              },
            },
          },
        },
      },
    },
    "/api/focus/pull": {
      post: {
        tags: ["Focus"],
        summary: "拉取事项与日时段",
        description:
          "一次拉回当前用户全部事项；按 dates 批量拉取每日时段。某日无数据时对应值为 null。",
        parameters: [{ $ref: "#/components/parameters/XWxOpenid" }],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/FocusPullRequest",
              },
              example: {
                dates: ["2026-08-09", "2026-08-10"],
              },
            },
          },
        },
        responses: {
          200: {
            description: "成功",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FocusPullResponse",
                },
              },
            },
          },
          401: {
            description: "未获取到微信身份",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/focus/upsertActivities": {
      post: {
        tags: ["Focus"],
        summary: "整表替换事项列表",
        description:
          "整表替换 items（含软删除项）。使用文档级 updatedAt 做 LWW：仅当客户端 updatedAt 更大时写入。",
        parameters: [{ $ref: "#/components/parameters/XWxOpenid" }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/FocusUpsertActivitiesRequest",
              },
            },
          },
        },
        responses: {
          200: {
            description: "成功（accepted 表示是否写入）",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FocusUpsertActivitiesResponse",
                },
              },
            },
          },
          400: {
            description: "参数错误",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          401: {
            description: "未获取到微信身份",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/api/focus/upsertDay": {
      post: {
        tags: ["Focus"],
        summary: "按日 upsert 时段",
        description:
          "按 date 整日替换 slots（稀疏 map，key 为小时 0-23）。清空该日时传 slots: {}。与该日已有时段的 max(updatedAt) 做 LWW。",
        parameters: [{ $ref: "#/components/parameters/XWxOpenid" }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/FocusUpsertDayRequest",
              },
            },
          },
        },
        responses: {
          200: {
            description: "成功（accepted 表示是否写入）",
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/FocusUpsertDayResponse",
                },
              },
            },
          },
          400: {
            description: "参数错误",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          401: {
            description: "未获取到微信身份",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
  },
  components: {
    parameters: {
      XWxOpenid: {
        name: "x-wx-openid",
        in: "header",
        required: false,
        description: "微信云托管注入的用户 OpenID",
        schema: {
          type: "string",
        },
      },
      XWxSource: {
        name: "x-wx-source",
        in: "header",
        required: false,
        description: "微信云托管来源标识",
        schema: {
          type: "string",
        },
      },
    },
    schemas: {
      CountUpdateRequest: {
        type: "object",
        required: ["action"],
        properties: {
          action: {
            type: "string",
            enum: ["inc", "clear"],
            description: "inc 表示加一，clear 表示清零",
          },
        },
      },
      CountResponse: {
        type: "object",
        properties: {
          code: {
            type: "integer",
            example: 0,
          },
          data: {
            type: "integer",
            description: "当前计数值",
            example: 42,
          },
        },
      },
      LoginRequest: {
        type: "object",
        properties: {
          nickname: {
            type: "string",
            description: "昵称",
          },
          avatarUrl: {
            type: "string",
            description: "头像 URL",
          },
          phone: {
            type: "string",
            description: "手机号",
          },
          unionid: {
            type: "string",
            description: "开放平台统一标识",
          },
        },
      },
      WxUser: {
        type: "object",
        properties: {
          id: {
            type: "integer",
            example: 1,
          },
          openid: {
            type: "string",
          },
          unionid: {
            type: "string",
            nullable: true,
          },
          nickname: {
            type: "string",
            nullable: true,
          },
          avatarUrl: {
            type: "string",
            nullable: true,
          },
          phone: {
            type: "string",
            nullable: true,
          },
          lastLoginAt: {
            type: "string",
            format: "date-time",
            nullable: true,
          },
          createdAt: {
            type: "string",
            format: "date-time",
          },
          updatedAt: {
            type: "string",
            format: "date-time",
          },
        },
      },
      LoginResponse: {
        type: "object",
        properties: {
          code: {
            type: "integer",
            example: 0,
          },
          data: {
            $ref: "#/components/schemas/WxUser",
          },
        },
      },
      ErrorResponse: {
        type: "object",
        properties: {
          code: {
            type: "integer",
            example: -1,
          },
          error: {
            type: "string",
          },
        },
      },
      FocusActivityItem: {
        type: "object",
        required: ["id", "name", "color", "deleted", "createdAt", "updatedAt"],
        properties: {
          id: { type: "string", example: "act_m5k2_ab12cd" },
          name: { type: "string", example: "睡觉" },
          color: { type: "string", example: "#5B6B8C" },
          deleted: { type: "boolean", example: false },
          createdAt: { type: "number", example: 1736000000000 },
          updatedAt: { type: "number", example: 1736000000000 },
        },
      },
      FocusActivitiesDoc: {
        type: "object",
        nullable: true,
        properties: {
          _id: { type: "string", description: "等于 openid" },
          openid: { type: "string" },
          items: {
            type: "array",
            items: { $ref: "#/components/schemas/FocusActivityItem" },
          },
          updatedAt: { type: "number", description: "文档级修订时间（ms）" },
          schemaVersion: { type: "integer", example: 1 },
        },
      },
      FocusDayDoc: {
        type: "object",
        nullable: true,
        properties: {
          openid: { type: "string" },
          date: {
            type: "string",
            description: "日期 YYYY-MM-DD",
            example: "2026-08-09",
          },
          slots: {
            type: "object",
            additionalProperties: { type: "string" },
            description: "稀疏时段 map，key 为小时 0-23，value 为 activityId",
            example: {
              "9": "act_m5k2_ab12cd",
              "14": "act_m5k3_ef34gh",
            },
          },
          updatedAt: {
            type: "number",
            description: "该日时段中的最大修订时间（ms）",
          },
          schemaVersion: { type: "integer", example: 1 },
        },
      },
      FocusPullRequest: {
        type: "object",
        properties: {
          dates: {
            type: "array",
            items: { type: "string" },
            description: "要拉取的日期列表（YYYY-MM-DD）",
            example: ["2026-08-09", "2026-08-10"],
          },
        },
      },
      FocusPullResponse: {
        type: "object",
        properties: {
          code: { type: "integer", example: 0 },
          data: {
            type: "object",
            properties: {
              activities: { $ref: "#/components/schemas/FocusActivitiesDoc" },
              days: {
                type: "object",
                additionalProperties: {
                  $ref: "#/components/schemas/FocusDayDoc",
                },
                description: "以 date 为键；无数据的日期为 null",
              },
            },
          },
        },
      },
      FocusUpsertActivitiesRequest: {
        type: "object",
        required: ["items", "updatedAt"],
        properties: {
          items: {
            type: "array",
            items: { $ref: "#/components/schemas/FocusActivityItem" },
          },
          updatedAt: {
            type: "number",
            description: "文档级修订时间（ms），用于 LWW",
            example: 1736150000000,
          },
          schemaVersion: {
            type: "integer",
            description: "协议版本，当前固定 1",
            example: 1,
          },
        },
      },
      FocusUpsertActivitiesResponse: {
        type: "object",
        properties: {
          code: { type: "integer", example: 0 },
          data: {
            type: "object",
            properties: {
              accepted: {
                type: "boolean",
                description: "是否写入；LWW 拒绝时为 false",
              },
              reason: {
                type: "string",
                example: "lww_reject",
                description: "仅 accepted=false 时出现",
              },
              activities: { $ref: "#/components/schemas/FocusActivitiesDoc" },
            },
          },
        },
      },
      FocusUpsertDayRequest: {
        type: "object",
        required: ["date", "slots", "updatedAt"],
        properties: {
          date: {
            type: "string",
            example: "2026-08-09",
          },
          slots: {
            type: "object",
            additionalProperties: { type: "string" },
            description: "稀疏时段 map，key 为小时 0-23",
            example: {
              "9": "act_m5k2_ab12cd",
              "10": "act_m5k2_ab12cd",
            },
          },
          updatedAt: {
            type: "number",
            example: 1736150400000,
          },
          schemaVersion: {
            type: "integer",
            example: 1,
          },
        },
      },
      FocusUpsertDayResponse: {
        type: "object",
        properties: {
          code: { type: "integer", example: 0 },
          data: {
            type: "object",
            properties: {
              accepted: { type: "boolean" },
              reason: { type: "string", example: "lww_reject" },
              day: { $ref: "#/components/schemas/FocusDayDoc" },
            },
          },
        },
      },
    },
  },
};
