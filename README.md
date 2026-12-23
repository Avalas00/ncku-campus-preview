# 成大 3D 校園

全螢幕展示頁：開場畫面、八校區切換、白天／黃昏／夜晚、運鏡導覽、建築清單，以及八校區步行（WASD／滑鼠，手機用虛擬搖桿；連點地面可直接走進去；步行是模型視角，不代表現地可通行）。可用 `index.html?campus=kuang-fu` 直接開某一校區。

- 八校區模型：Founoun Dhhibi 製作，取自 Mall_Gaurd 的 `zone/dong-ning-20261204`（commit `f5a721f`）。`assets/founoun/*.glb.gz` 是無損 gzip，瀏覽器載入時解開。
- 成功校區的總圖書館換成 `assets/scene01/` 的 Blender 模型，光影以 Blender Cycles 烘焙成 `assets/founoun/library-light.webp`。其他建築使用即時陰影，不是 Cycles 畫面。
- 原模型有部分行道樹落在車道上，已移到最近的路邊空位（平均約 2 公尺），少數無空位者移除；位置為示意。
- 建築高度與外觀部分為估算或示意，不是實測圖。

網站為 Three.js r180 靜態專案，需以 HTTP 開啟。成功校區完整 Blender 模型區塊保留在 `assets/scene01/`，清單為 `data/native-tiles.json`。

基礎圖資 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL。Three.js 授權見 `vendor/three/LICENSE`。
