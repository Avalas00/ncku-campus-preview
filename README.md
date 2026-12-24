# 成大 3D 校園

全螢幕展示頁：開場畫面、八校區切換、白天／黃昏／夜晚、運鏡導覽、建築清單，以及八校區步行（WASD／滑鼠，手機用虛擬搖桿；連點地面可直接走進去；步行是模型視角，不代表現地可通行）。可用 `index.html?campus=kuang-fu` 直接開某一校區。

- 其餘校區與周邊模型：Founoun Dhhibi 製作，取自 Mall_Gaurd 的 `zone/dong-ning-20261204`（commit `f5a721f`）。`assets/founoun/*.glb.gz` 是無損 gzip，瀏覽器載入時解開。
- 成功校區整區、光復校區成功湖、自強校區電機系館，使用專案自己的 Blender 模型（`NCKU_Campus_V16G.blend`），放在 `assets/blender/`。材質烘成可重複貼圖，光影以 Blender Cycles 烘焙；重複物件、樹與玻璃使用即時光。
- 光復、力行、成杏、敬業、勝利、東寧校區另有逐棟調查的細節模型（`assets/survey/`，同樣取自 Mall_Gaurd），載入時取代原本的簡化方塊。
- 八校區共用一張地圖（`world.js`、`data/world.json`、`assets/world/`）：步行時只載入附近的校區，每個校區只畫自己的地面，視野外與霧後的部分不渲染。
- 成功校區的白天、黃昏、夜晚各有一套以 Blender Cycles 預先烘好的光（含樹影與路燈），切換時換圖，不做即時運算。路燈位置取自同一個 Blender 檔；樹位、新園旁機車停車區的位置依內政部國土測繪中心 2023 年正射影像判讀（停車區與校名牆的樣式參考街景，尺寸為估計），樹形為示意。
- 自強校區啟端館依 2022 年啟用報導的正面照片重建；側面、背面、內部深度與各部尺寸為推估。
- 原模型有部分行道樹落在車道上，已移到最近的路邊空位（平均約 2 公尺），少數無空位者移除；位置為示意。
- 建築高度與外觀部分為估算或示意，不是實測圖。

網站為 Three.js r180 靜態專案，需以 HTTP 開啟。成功校區完整 Blender 模型區塊保留在 `assets/scene01/`，清單為 `data/native-tiles.json`。

基礎圖資 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL。Three.js 授權見 `vendor/three/LICENSE`。
