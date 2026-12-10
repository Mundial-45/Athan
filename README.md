# Athan

Horarios de oración en cualquier lugar del mundo, instalable como app (PWA). 24 idiomas: español, français, English, العربية, Indonesia, اردو, বাংলা, Türkçe, فارسی, Melayu, Русский, Hausa, Kiswahili, Oʻzbekcha, پښتو, Soomaali, Қазақша, Azərbaycanca, Bosanski, Shqip, Deutsch, Italiano, Português, Nederlands.

**Primer arranque:** idioma → ciudad → se aplica el método por defecto del país (se puede cambiar en Ajustes).

**Pestañas**
1. **Inicio:** ciudad, fecha (gregoriana e hijri), próxima oración con cuenta atrás y un zikr/dua que cambia solo cada 30 minutos (toca para otro).
2. **Horarios:** Imsak, Fajr, salida del sol, Dhuhr, Asr, Maghrib, Isha, mitad de la noche y último tercio; navegación por días y Qibla.
3. **Qibla:** brújula con el sensor del móvil; la Kaaba se pone arriba y se vuelve verde al mirar hacia la Qibla.
4. **Ajustes:** idioma, ciudad, formato de hora, método (26 + personalizado), Asr, latitudes altas, minutos de Imsak, ajuste por oración, avisos (notificación, sonido, aviso previo, vibración).
5. **Información:** cómo se calcula, avisos importantes, privacidad y fuentes.

Cálculo: salida/puesta del Sol con las series de NOAA; Maghrib = puesta + 1 min; Imsak = Fajr − 20/15/10/5 min según el ángulo de Fajr (12°/14°/15°/18°).

Ficheros: `index.html`, `style.css`, `app.js`, `i18n.js`, `i18n-more.js`, `adhkar.js`, `calendar.js`, `prayer-times.js`.
