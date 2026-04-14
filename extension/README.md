# Browser Extension

这是 CPA 批量转换器的浏览器插件版本，适合 Chrome 和 Edge 的开发者模式加载。

## 目录

- `manifest.json`: Manifest V3 配置
- `popup.html`: 扩展弹窗入口
- `dashboard.html`: 完整工作台页面
- `converter-core.js`: 本地转换核心
- `dashboard.js`: 工作台交互逻辑

## 加载方式

1. 打开 Chrome 或 Edge 的扩展管理页
2. 开启“开发者模式”
3. 选择“加载已解压的扩展程序”
4. 选择当前目录：

```text
/Users/aiden/Desktop/Project/sub2api/sub2api-deploy/project/extension
```

## 使用方式

1. 点击扩展图标
2. 在弹窗中打开工作台
3. 导入多个 CPA JSON 文件，或直接导入整个目录
4. 按需填写 `type` 过滤条件
5. 下载生成的 `sub2api-account-{timestamp}.json`

## 设计说明

- 不依赖后端接口
- 不发起网络请求
- 使用 `chrome.storage.local` 保存筛选条件和文件名前缀
- 数据只在扩展页本地处理
