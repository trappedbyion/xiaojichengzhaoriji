# 金币自律 · 每日计划

用「金币 = 时间」帮助克服懒惰、规律安排工作与学习的每日计划 App。四大类任务：🌳大树（长期）· ⚡闪电（单次）· 💧雨露（生活健康）· 🧩拼图（月度）。

## 目录结构

- `app/` — 网页版（PWA），浏览器即用，支持 Supabase 云同步。
- `harmonyos/` — 鸿蒙原生工程（ArkTS + ArkWeb 包装网页版），带定时提醒 / 铃声 / 振动。

## 快速开始

**网页版**（电脑 / 手机浏览器）：
```bash
cd app
python -m http.server 8123
# 浏览器打开 http://127.0.0.1:8123
```

**鸿蒙版**：见 [`harmonyos/README.md`](harmonyos/README.md)，用 DevEco Studio 构建。

> 注：`harmonyos/entry/src/main/resources/rawfile/` 是网页版的打包副本，改动网页版后需重新同步。
