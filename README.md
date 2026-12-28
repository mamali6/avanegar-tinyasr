# آوانگار (Avanegar) — تبدیل آفلاین ویس، فیلم و عکس به متن فارسی + دسته‌بندی هوشمند

یک وب‌اپلیکیشن پیش‌رونده (**PWA**) و کاملاً آفلاین قابل استقرار روی **Cloudflare Workers** که همه‌چیز را **۱۰۰٪ داخل مرورگر و روی دستگاه کاربر** انجام می‌دهد:

* **🎙️ تبدیل ویس به متن (TinyASR WebAssembly):** ضبط زنده از میکروفون (Streaming) یا آپلود ویس‌های تلگرام (`.ogg`/`.opus`)، `.mp3`، `.wav`، `.m4a` با پشتیبانی از **فارسی**، تشخیص خودکار زبان (`TinyLID`) و ده‌ها زبان دیگر.
* **🎬 تبدیل فیلم به زیرنویس استاندارد (`SRT` / `WebVTT`):** آپلود ویدیو (`MP4`, `MOV`, `WebM`, `MKV`)، زمان‌بندی جمله‌به‌جمله با پخش‌کننده ویدیو + زیرنویس زنده، ویرایش مستقیم خطوط و دانلود فایل `.srt` فارسی (UTF-8 BOM) و `.vtt`.
* **📄 خواندن عکس، اسکن و PDF فارسی (خط‌خوان — Khatkhan OCR):** استخراج آفلاین متن فارسی چاپی از عکس کتاب، فاکتور، نامه، دوربین گوشی و فایل‌های PDF چندصفحه‌ای با `onnxruntime-web` چندرشته‌ای و پشتیبانی از نیم‌فاصله و اعداد.
* **🗂️ دسته‌بندی هوشمند و استخراج کارها:** موتور آفلاین فارسی/انگلیسی با دسته‌های قابل ویرایش و کلمات کلیدی دلخواه + استخراج خودکار Action Items + گزینه اختیاری اتصال به Gemini / OpenAI API برای خلاصه‌سازی و دسته‌بندی معنایی.
* **📱 ۱۰۰٪ آفلاین روی گوشی (PWA):** کش کامل پوسته اپ، فونت لوکال `Vazirmatn`، مدل‌های صوتی و OCR در `Cache Storage` و ذخیره یادداشت‌ها در `IndexedDB`.

---

## اجرای لوکال

```bash
npm install
npm run dev
```

برای تست همراه با Cloudflare Worker (پروکسی و کش لبه `/models/*` و `/ocr-models/*`):

```bash
npm run cf:dev
```

## دیپلوی روی Cloudflare Workers

```bash
wrangler login --device
npm run deploy
```

Worker به‌طور خودکار:
* فایل‌های استاتیک و باینری‌های WebAssembly را با هدرهای `COOP / COEP` (برای اجرای چندرشته‌ای `SharedArrayBuffer`) سرو می‌کند.
* مسیر `/models/*` (مدل‌های TinyASR) و `/ocr-models/*` (مدل‌های Khatkhan) را از طریق لبه کلادفلر کش و استریم می‌کند.

---

## لایسنس و منابع متن‌باز

این پروژه تحت لایسنس **GNU General Public License v3.0 or later (GPL-3.0)** منتشر شده است و از پروژه‌های متن‌باز زیر استفاده می‌کند:

* **[TinyASR](https://github.com/dkaraush/tinyasr)** (`TelegramMessenger/TinyASR`) — GPL-3.0-or-later
* **[Khatkhan (خط‌خوان)](https://github.com/RezaRoustaei/khatkhan)** (`RezaRoustaei/khatkhan`) — Apache-2.0 (واژه‌نامه‌ها: CC BY-SA 4.0)
* **[Silero VAD](https://github.com/snakers4/silero-vad)** — MIT
* **[ONNX Runtime Web](https://github.com/microsoft/onnxruntime)** — MIT
* **[PDF.js](https://github.com/mozilla/pdf.js)** — Apache-2.0
* **[Vazirmatn Font](https://github.com/rastikerdar/vazirmatn)** — SIL Open Font License 1.1
