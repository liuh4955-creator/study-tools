# Study Tools Deploy（个人学习工具箱）

纯前端静态学习工具合集，开箱即用，可直接托管至 **GitHub Pages**，在手机、iPad 与桌面端随时打开访问。

## 包含工具

1. **《高等反应工程》开卷速查系统** (`./exam_search_tool/index.html`)
   - 单文件离线版，包含结构化章节导览与关键词高亮秒搜。
2. **《雅思词汇真经》沉浸刷词系统** (`./ielts_vocab_web/index.html`)
   - 包含词库数据（`data/ielts_data.js`）、Web Speech API 英/美音朗读、语境短文学习、生词本以及学习进度 JSON 备份/恢复。

## 目录结构

```text
study-tools-deploy/
├── index.html                  # 统一导航入口主页
├── .gitignore
├── README.md
├── exam_search_tool/
│   └── index.html              # 《高等反应工程》开卷速查系统
└── ielts_vocab_web/
    ├── index.html              # 《雅思词汇真经》沉浸刷词系统
    ├── styles.css
    ├── app.js
    ├── audio.js
    └── data/
        └── ielts_data.js       # 前端词库数据包
```

## 部署至 GitHub Pages

1. 在 GitHub 上新建一个仓库（例如 `study-tools`）。
2. 在本目录中关联远程仓库并推送：
   ```bash
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开仓库的 **Settings → Pages**，在 **Build and deployment** 中选择：
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)`
4. 保存后等待 1–2 分钟，即可通过 `https://<你的用户名>.github.io/<仓库名>/` 访问。
