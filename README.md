# AI 人臉情緒識別網站（Emotion.AI）

深色科技風的 Flask 網站，使用瀏覽器攝影機擷取畫面，後端以 DeepFace 分析開心、難過、生氣，並以 MediaPipe 眼睛閉合時間簡易估計疲憊。

## 功能
- 瀏覽器攝影機即時畫面
- 四種情緒：開心、難過、生氣、疲憊
- 情緒分數、工作階段統計圖表
- 重設統計、停止攝影機
- 不會自動保存傳入的影像

## 本機執行（建議先測試）
建議使用 Python 3.10。

```bash
python -m venv .venv
# Windows:
.venv\\Scripts\\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt
python app.py
```

瀏覽器開啟 http://127.0.0.1:5000，允許使用攝影機。第一次執行 DeepFace 可能下載模型，需要網路連線。

## 部署成線上網站（Render + Docker）
1. 將整個專案資料夾推送到自己的 GitHub repository。
2. 登入 Render，選擇 **New + → Web Service**，連接該 GitHub repository。
3. Runtime 選 Docker，選擇可用的付費方案（模型推論需要記憶體與 CPU；免費方案可能因資源不足而休眠或部署失敗）。
4. 部署完成後，使用 Render 提供的 HTTPS 網址開啟網站。
5. 在瀏覽器允許攝影機權限。

也可使用 Render Blueprint 匯入 `render.yaml`。

## 重要部署提醒
- 瀏覽器通常只允許在 HTTPS 或 localhost 使用攝影機；正式線上網址必須使用 HTTPS。
- DeepFace / TensorFlow 模型第一次載入可能較慢，且雲端 CPU 推論會有延遲。
- 此範例使用單一 Gunicorn worker，並以單一程序內的 MediaPipe FaceMesh 處理請求；若要多人同時使用，需改為每個請求/工作者各自建立模型實例，並加入佇列與資源控管。
- 此網站不是醫療或心理診斷工具。臉部表情不等於真實情緒；「疲憊」只依持續閉眼作粗略估計。
- 影像會傳送至部署網站的伺服器做分析。請先取得使用者同意，避免在未告知情況下分析他人；不要部署在公開場合用來監控他人。
- 建議加上登入、速率限制、HTTPS、隱私權政策及資料保留政策後再公開提供服務。

## 可調參數
- `EAR_THRESHOLD`：眼睛閉合判斷門檻，預設 0.18。
- `TIRED_SECONDS`：持續閉眼多久後顯示疲憊，預設 1.2 秒。

## 專案結構
```text
emotion_detection_website/
├── app.py
├── requirements.txt
├── Dockerfile
├── render.yaml
├── README.md
├── templates/
│   └── index.html
└── static/
    ├── css/style.css
    └── js/app.js
```
