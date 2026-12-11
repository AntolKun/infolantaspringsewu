CREATE TABLE IF NOT EXISTS categories (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE,
  color text NOT NULL,
  icon text NOT NULL
);

CREATE TABLE IF NOT EXISTS markers (
  id serial PRIMARY KEY,
  category_id int NOT NULL REFERENCES categories(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  trigger_radius int NOT NULL DEFAULT 100 CHECK (trigger_radius BETWEEN 10 AND 5000),
  voice_text text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS marker_images (
  id serial PRIMARY KEY,
  marker_id int NOT NULL REFERENCES markers(id) ON DELETE CASCADE,
  filename text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Koridor: ruas jalan rawan macet. geometry = [[lat, lng], ...]. Status berlaku sampai status_until (null = sampai diubah).
CREATE TABLE IF NOT EXISTS corridors (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  geometry jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'lancar' CHECK (status IN ('lancar', 'padat', 'macet', 'tutup')),
  status_note text NOT NULL DEFAULT '',
  status_until timestamptz,
  status_updated_at timestamptz NOT NULL DEFAULT now(),
  status_updated_by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Jalur alternatif untuk satu koridor (menghubungkan dua ujungnya).
CREATE TABLE IF NOT EXISTS alt_routes (
  id serial PRIMARY KEY,
  corridor_id int NOT NULL REFERENCES corridors(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  geometry jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Status otomatis dari data lalu lintas (TomTom). Status manual di kolom `status` tetap menang bila masih berlaku.
-- Marker yang announce=false hanya tampil di peta (tanpa suara/peringatan saat mendekat).
ALTER TABLE markers ADD COLUMN IF NOT EXISTS announce boolean NOT NULL DEFAULT true;

ALTER TABLE corridors ADD COLUMN IF NOT EXISTS auto_status text CHECK (auto_status IN ('lancar', 'padat', 'macet', 'tutup'));
ALTER TABLE corridors ADD COLUMN IF NOT EXISTS auto_ratio real;
ALTER TABLE corridors ADD COLUMN IF NOT EXISTS auto_at timestamptz;

-- Jalur alternatif juga punya status (manual + otomatis), supaya tidak menawarkan jalur yang ikut macet.
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'lancar' CHECK (status IN ('lancar', 'padat', 'macet', 'tutup'));
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS status_note text NOT NULL DEFAULT '';
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS status_until timestamptz;
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS status_updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS status_updated_by text NOT NULL DEFAULT '';
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS auto_status text CHECK (auto_status IN ('lancar', 'padat', 'macet', 'tutup'));
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS auto_ratio real;
ALTER TABLE alt_routes ADD COLUMN IF NOT EXISTS auto_at timestamptz;

-- Pemakaian layanan lalu lintas pihak ketiga per hari (tile TomTom), dipakai sebagai pagar kuota.
CREATE TABLE IF NOT EXISTS traffic_usage (
  day date NOT NULL,
  kind text NOT NULL,
  n int NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

-- Riwayat pemeriksaan kesehatan layanan (dipakai halaman Pemantauan). Dihapus otomatis setelah 14 hari.
CREATE TABLE IF NOT EXISTS checks (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  component text NOT NULL,
  status text NOT NULL CHECK (status IN ('ok', 'warn', 'down')),
  ms int,
  detail text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS checks_component_at ON checks (component, at DESC);

-- Kata pencarian yang tidak menghasilkan apa pun (dari aplikasi user). Dipakai admin untuk tahu tempat apa yang perlu ditambah.
CREATE TABLE IF NOT EXISTS search_misses (
  q text PRIMARY KEY,
  hits int NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO categories (name, color, icon) VALUES
  ('Rawan Laka',     '#dc2626', '⚠️'),
  ('Rawan Macet',    '#ea580c', '🚦'),
  ('Pos Pengamanan', '#2563eb', '👮'),
  ('Pos Pelayanan',  '#16a34a', '🏥'),
  ('Rest Area',      '#0d9488', '☕'),
  ('SPBU',           '#ca8a04', '⛽'),
  ('Rumah Sakit',    '#db2777', '➕')
ON CONFLICT (name) DO NOTHING;

INSERT INTO settings (key, value) VALUES
  ('map_provider',    'leaflet'),
  ('basemap',         'local'),
  ('google_maps_key', ''),
  ('tile_url',        'https://tile.openstreetmap.org/{z}/{x}/{y}.png'),
  ('center_lat',      '-5.3585'),
  ('center_lng',      '104.974'),
  ('zoom',            '13'),
  ('traffic_layer',   'off'),
  ('traffic_auto',    'off'),
  ('search_provider', 'photon'),
  ('mapbox_token',    ''),
  ('mapbox_style',    'mapbox/streets-v12')
ON CONFLICT (key) DO NOTHING;
