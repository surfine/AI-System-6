<!-- canonical-source: tooling/icon-generation/completion/TYPECYCLE-MASTERS-NEEDED.md -->
<!-- source-sha256: 91916aa73d84a02b4f67d8472732a0ffc24d8223ae01bcbaffbfc57ccdbe24fc -->

> 英文版为准；本译文仅供人类参考。

> **目前的状态（2026-11-15）**：这 10 个路径上放的是**临时线稿占位**，由 `draw-typecycle-placeholder.py` 用代码画出（侧面的自行车，后货架上载着一张软盘，各时代用各自的配色），不是 Image Gen 母版。所有者于 2026-11-15 比照 clioWrite 的先例裁定：让字行车在十二种外观里都有自己的图标 id（`typecycle`），不再借用 `fileFloppy`，并让 `completion-era-icons` 发布闸门通过。这与本目录 README「不用代码绘制的图案替代」的规矩相反，是一次有意、临时的例外。Classic 的 1-bit 档由占位图取阈值得出，System 7 由 Classic 上色得出，所以 Classic 母版一换，两者都会重画。Aaron 生成的正式母版到位后，直接覆盖同名文件，再跑下文的命令，并删除 `draw-typecycle-placeholder.py`。

# Typecycle 母版清單（Aaron 用 Image Gen 產出）

提示詞與程式碼都已備好，只缺這 10 張母版。照 mingwen 與 clioWrite 的規格：1254×1254 RGBA、真透明背景（不是白底或棋盤格）、主體約佔 86%（mingwen 的母版實測不透明範圍約 1094/1254）。每張要單獨生成，產出後放進下列路徑。

| 母版放這裡（`tooling/icon-generation/completion/` 之下） | 用哪份提示詞（`prompts/` 之下） |
| --- | --- |
| `masters/classic/typecycle.png` | `classic/typecycle.txt` |
| `masters/platinum/typecycle.png` | `platinum/typecycle.txt` |
| `masters/aqua/typecycle.png` | `aqua/typecycle.txt` |
| `masters/snow-leopard/typecycle.png` | `snow-leopard/typecycle.txt` |
| `masters/yosemite/typecycle.png` | `yosemite/typecycle.txt` |
| `masters/big-sur/typecycle.png` | `big-sur/typecycle.txt` |
| `masters/nextstep/typecycle.png` | `nextstep/typecycle.txt` |
| `masters/liquid-glass/typecycle.png` | `liquid-glass/typecycle.txt`（先生成這張） |
| `masters/liquid-glass/typecycle-dark.png` | `liquid-glass/typecycle-dark.txt`（以上一張為底做編輯） |
| `masters/liquid-glass/typecycle-clear.png` | `liquid-glass/typecycle-clear.txt`（以 default 那張為底做編輯） |

放好之後，整合者在 worktree 跑一次：

```
npm run build:completion-icons
```

它會產出各時代 16/32/64/128 等級的圖、寫入 `apps/desktop/assets/themes/completion-icon-extension.json`（雜湊由建置寫，不要手寫），並重建 System 7 家族。再跑 `npm run verify:changed -- --base HEAD`。
