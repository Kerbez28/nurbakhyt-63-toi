# Нұрбақыт — 63 жас Зейнет той (Цифрлық шақырту сайты)

## Іске қосу (Node.js + SQLite немесе Supabase)

1. Тәуелділіктерді орнатыңыз:
   ```bash
   npm install
   ```

2. `.env.example` файлын `.env` деп көшіріп, құпия сөзді орнатыңыз:
   ```bash
   cp .env.example .env
   ```
   `.env` ішінде:
   - `ADMIN_PASSWORD` — той иелеріне арналған әкімші панелінің құпия сөзі.
   - `SESSION_SECRET` — кездейсоқ ұзын құпия жол.
   - Қаласаңыз, `SUPABASE_URL` және `SUPABASE_SERVICE_ROLE_KEY` мәндерін толтырып, `supabase_schema.sql` скриптін Supabase SQL Editor ішінде орындаңыз. Толтырылмаса, деректер автоматты түрде `data/rsvps.db` (SQLite) файлында сақталады.

3. Серверді іске қосыңыз:
   ```bash
   npm start
   ```

4. Әкімші панеліне кіру:
   - Қонақтарға көрінбейді.
   - Сайт мекенжайының соңына `#admin` қосып ашыңыз (мысалы: `https://yourdomain.com/#admin`), содан кейін `.env` ішіндегі `ADMIN_PASSWORD` арқылы кіріңіз.
