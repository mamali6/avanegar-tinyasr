# آوانگار (Avanegar) — تبدیل آفلاین ویس، فیلم و عکس به متن فارسی + دسته‌بندی هوشمند

یک اپلیکیشن **تحت‌وب (PWA روی Cloudflare Workers)** و **اندروید بومی (Capacitor APK)** که همه‌چیز را **۱۰۰٪ آفلاین روی دستگاه کاربر** انجام می‌دهد:

* **🎙️ تبدیل ویس به متن (TinyASR WebAssembly):** ضبط زنده از میکروفون (Streaming) یا آپلود ویس‌های تلگرام (`.ogg`/`.opus`)، `.mp3`، `.wav`، `.m4a` با پشتیبانی از **فارسی**، تشخیص خودکار زبان (`TinyLID`) و ده‌ها زبان دیگر.
* **🎬 استودیو زیرنویس ویدیو (`SRT` / `WebVTT`):** آپلود ویدیو (`MP4`, `MOV`, `WebM`, `MKV`)، پخش ویدیو با زیرنویس زنده، پریست **فیلم/یوتیوب** و **کوتاه ریلز/شورتس**، شیفت زمانی (`+/- 0.1s`, `+/- 0.5s`)، شکستن/ادغام خطوط و خروجی استاندارد `.srt` فارسی (UTF-8 BOM) و `.vtt`.
* **📄 خواندن عکس، اسکن و PDF فارسی (خط‌خوان — Khatkhan OCR):** استخراج آفلاین متن فارسی چاپی از عکس کتاب، فاکتور، نامه، دوربین گوشی و PDF چندصفحه‌ای با `onnxruntime-web` چندرشته‌ای، **هایلایت خطوط مشکوک** و ویرایش خط‌به‌خط.
* **🌐 مترجم آفلاین ۸۲ زبان + ترجمه زیرنویس SRT (TinyTranslate WebAssembly):** ترجمه مستقیم متن، یادداشت‌ها و زیرنویس‌های SRT فیلم‌ها (تک‌زبانه یا دوزبانه!) بین فارسی و ۸۲ زبان دیگر بدون سرور.
* **✨ ویراستار فارسی + خروجی Word (`.docx`):** اصلاح یک‌کلیکه نیم‌فاصله‌ها، حروف `ی/ک`، اعداد فارسی و علائم نگارشی + تولید فایل استاندارد `.docx` راست‌به‌چپ.
* **✅ مدیریت یکپارچه کارها (To-Do Hub) + ادغام چند فایل:** تجمیع خودکار تمام کارها و یادآوری‌های استخراج‌شده از همه ویس‌ها و اسکن‌ها + امکان ادغام چند ویس جلسه یا چند صفحه کتاب در یک یادداشت واحد.
* **🗂️ دسته‌بندی هوشمند + بکاپ و بازیابی JSON:** موتور آفلاین فارسی/انگلیسی با دسته‌های دلخواه، گزینه اختیاری Gemini / OpenAI API، خروجی Markdown/JSON و بازیابی بکاپ JSON.
* **📱 تجربه بومی موبایل:** نوار ناوبری پایین صفحه، جلوگیری از خاموش شدن صفحه حین پردازش (`Wake Lock`)، اشتراک‌گذاری مستقیم از تلگرام (`Web Share Target`) و **نسخه اندروید (`.apk`)**.

---

## دانلود نسخه اندروید (APK)

فایل نصبی اندروید به‌صورت خودکار توسط **GitHub Actions** از آخرین کد ساخته و در بخش **Releases** منتشر می‌شود:

* دانلود مستقیم آخرین نسخه: [GitHub Releases (`android-latest`)](https://github.com/mamali6/avanegar-tinyasr/releases/tag/android-latest)

برای بیلد دستی نسخه اندروید (نیازمند Android Studio / JDK 21):

```bash
npm install
npm run android:sync
cd android && ./gradlew assembleDebug
```

---

## اجرای لوکال و دیپلوی روی Cloudflare Workers

```bash
npm install
npm run dev       # اجرای لوکال
npm run cf:dev    # تست با Cloudflare Worker لوکال
npm run deploy    # دیپلوی روی Cloudflare Workers
```

---

## لایسنس و منابع متن‌باز

این پروژه تحت لایسنس **GNU General Public License v3.0 or later (GPL-3.0)** منتشر شده است و از پروژه‌های متن‌باز زیر استفاده می‌کند:

* **[TinyASR](https://github.com/dkaraush/tinyasr)** (`TelegramMessenger/TinyASR`) — GPL-3.0-or-later
* **[Khatkhan (خط‌خوان)](https://github.com/RezaRoustaei/khatkhan)** (`RezaRoustaei/khatkhan`) — Apache-2.0 (واژه‌نامه‌ها: CC BY-SA 4.0)
* **[Silero VAD](https://github.com/snakers4/silero-vad)** — MIT
* **[ONNX Runtime Web](https://github.com/microsoft/onnxruntime)** — MIT
* **[PDF.js](https://github.com/mozilla/pdf.js)** — Apache-2.0
* **[Capacitor](https://capacitorjs.com/)** — MIT
* **[Vazirmatn Font](https://github.com/rastikerdar/vazirmatn)** — SIL Open Font License 1.1
