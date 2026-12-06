# 飞书应用权限配置指南

Repo Insight 用飞书**应用身份**推送趋势报告，需要以下权限。全部是「应用身份」（tenant）权限，开通后需**发布新版本**才生效。

## 一、必须开通

| 权限码 | 名称 | 用途 |
|---|---|---|
| `im:message:send_as_bot` | 以应用身份发消息 | 发送卡片/文本消息 |
| `im:chat:readonly` | 获取群组信息 | 列出机器人所在的群，拿到 `chat_id` |
| `im:resource:upload` | 上传图片或文件 | 把热力图 PNG 上传到飞书，内嵌进卡片 |
| `contact:user.base:readonly` | 获取用户基础信息 | 按邮箱/手机号查用户，拿到 `open_id` |


## 二、开通步骤

1. 打开 <https://open.feishu.cn/app>
2. 搜索上面每个权限码，点击「开通」
3. 回到应用首页 → **创建版本** → 提交发布（企业自建应用通常自动审批）
4. 发布通过后，重启 Repo Insight 服务

## 三、开通后能做什么

### 查群列表（拿 chat_id）

```bash
curl -s "https://open.feishu.cn/open-apis/im/v1/chats?page_size=50" \
  -H "Authorization: Bearer $TOKEN"
```

### 按邮箱查用户（拿 open_id）

```bash
curl -s -X POST "https://open.feishu.cn/open-apis/contact/v3/users/batch_get_id?user_id_type=open_id" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"emails":["jonas@example.com"]}'
```

### 发消息

```bash
curl -s -X POST "https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"receive_id":"oc_xxx","msg_type":"text","content":"{\"text\":\"hello\"}"}'
```

## 四、替代方案：群机器人 Webhook

如果不想配权限，用群机器人更简单，**只需一个 URL，零权限**：

1. 飞书群 → 右上角 `...` → 设置 → 群机器人
2. 添加机器人 → 自定义机器人 → 起个名字
3. 复制 Webhook 地址（`https://open.feishu.cn/open-apis/bot/v2/hook/xxxx`）
4. 填进 Repo Insight 的「推送飞书」对话框，或写进 `.env` 的 `FEISHU_WEBHOOK`

> 群机器人的限制：只能发文本和卡片，不能内嵌本地图片（需要先把图传到图床拿公网 URL）。
