# dspQR Transfer

Aplikasi transfer file melalui jaringan lokal (LAN). Pilih satu atau beberapa file dari browser, buat QR Code, lalu pindai QR dari perangkat lain yang terhubung ke jaringan Wi-Fi yang sama.

## Fitur

- Upload beberapa file sekaligus melalui browser.
- QR Code dengan alamat IP LAN dan kode berbagi 6 digit.
- Penerima dapat mengunduh satu file secara langsung.
- Banyak file dapat diunduh sekaligus dalam satu arsip ZIP.
- Hapus file dari daftar sebelum membuat sesi berbagi.
- Upload file hingga 2 GB per file.
- Tidak memerlukan Express atau database eksternal untuk menjalankan server utama.

## Persyaratan

- Node.js 18 atau lebih baru
- npm

## Menjalankan di Android Termux

```sh
pkg update
pkg install nodejs-lts git
git clone https://github.com/dwisetyo1987/dspqr-transfer.git
cd dspqr-transfer
npm install
npm start
```

Buka alamat LAN yang ditampilkan di terminal, misalnya `http://192.168.1.28:3000`. Perangkat penerima harus berada pada jaringan lokal yang sama dan membuka QR/link yang dihasilkan.

Untuk mengganti port:

```sh
PORT=8000 npm start
```

## Penyimpanan dan perilaku sesi

- File yang diunggah disimpan pada folder `received/`.
- Daftar sesi berbagi disimpan di memori proses Node.js.
- File yang sudah diunggah disimpan di folder `received/`.
- Tombol **Bagikan File Baru** menghapus file pada sesi sebelumnya dan membatalkan kode berbagi lama sebelum kembali ke halaman pemilihan file.
- Sesi dan kode QR tidak bertahan setelah server dihentikan atau dimulai ulang. Buat sesi berbagi baru setelah restart.
- Aplikasi ini dirancang untuk jaringan lokal tepercaya. Siapa pun yang memiliki kode/link aktif dapat mengunduh file yang dibagikan.

## Catatan batas upload

Server menolak upload jika header Content-Length melebihi 2 GB. Pastikan ruang penyimpanan perangkat mencukupi. Pembuatan ZIP saat ini membaca isi file ke memori, sehingga ZIP berisi file besar dapat membutuhkan RAM yang signifikan.

## Versi

0.2.0 — Menggunakan implementasi LAN File Transfer terbaru berbasis Node.js HTTP.
