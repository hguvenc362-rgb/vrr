# VRBox El

VRBox için el takipli uygulama. Telefonun arka kamerası elleri görür (MediaPipe), jiroskop başı takip eder.

## APK'yı GitHub'da üretmek (bilgisayarda Android Studio gerekmez)

1. github.com'da yeni bir depo aç (ör. `vrbox-el`).
2. Bu klasörün **içindeki her şeyi** depoya yükle (`.github` klasörü dahil). Web arayüzünde "Add file > Upload files" ile sürükle-bırak yeterli. Gizli klasör görünmüyorsa zip'i bilgisayarda açıp `.github` klasörünü ayrıca sürükle.
3. Depoda **Actions** sekmesine gir. "APK uret" iş akışı otomatik başlar (başlamazsa "Run workflow").
4. Yeşil tik çıkınca (3-6 dk) çalışma sayfasının altındaki **Artifacts > VRBox-El-APK** dosyasını indir, zip'ten çıkan `.apk` dosyasını telefona at ve kur ("bilinmeyen kaynaklardan yükleme" izni gerekir).

İş akışı Three.js, MediaPipe ve el modelini kendisi indirip APK'nın içine gömer. Uygulama bunlar için sonradan internete ihtiyaç duymaz. İnternet yalnızca YouTube/Google ve 360° resimler için gerekir.

## Kullanım

- Telefonu VRBox'a tak, uygulamayı aç, **kamera iznini ver**.
- Eli kameranın önüne getir. İşaret parmağın imleç olur.
- **İşaret + baş parmağı birleştir (pinch)** = tıkla / sürükle.
- Üst çubuk: Ev, Uygulamalar, Harikalar, 👁 (gerçek/sanal ortam), ⌖ (ortala).
- YouTube/Google penceresi: başlık çubuğunu tutup sürükle, sağ alt köşeden büyüt/küçült, içeriğe dokunup sürükleyerek kaydır, kısa pinch ile tıkla.
- Kılıç oyunu: yumruk yapınca kılıç gelir. Balon oyunu: parmak uçlarıyla balonlara dokun.
- Android geri tuşu: pencereyi / oyunu / panoramayı kapatır.

## Ayarlar

- `app/src/main/assets/panos.js`: 360° resim listesi (kendi resimlerini ekleyebilirsin).
- `app/src/main/assets/app.js`: `DISP` (göz farkı), `uK` (mercek bozulması), kamera `fov`.
