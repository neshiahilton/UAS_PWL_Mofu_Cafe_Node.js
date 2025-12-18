import express from 'express';
import fetch from 'node-fetch';
import path from 'path';
import { fileURLToPath } from 'url';

// Di bagian atas app.js (setelah import)
let userToken = null;  // <--- Wadah token
let currentUser = null; // <--- Wadah data user (nama, role)



const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'html');
app.engine('html', (await import('ejs')).renderFile);



// Render halaman register
app.get('/register', (req, res) => {
    res.render('register');
});

// Proses registrasi
app.post('/auth/register', async (req, res) => {
    try {
        const response = await fetch('http://127.0.0.1:8000/api/register', {
            method: 'POST',
            headers: { 
                'Accept': 'application/json', 
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify({
                name: req.body.name,
                email: req.body.email,
                password: req.body.password,
                password_confirmation: req.body.password_confirmation // Laravel butuh ini untuk validasi 'confirmed'
            })
        });

        const result = await response.json();

        if (response.ok) {
            // Berhasil, arahkan ke login dengan pesan sukses
            res.redirect('/login?status=registered');
        } else {
            // Gagal, kirim pesan error
            res.send(`Registrasi Gagal: ${result.message || 'Cek kembali data Anda'}`);
        }
    } catch (error) {
        res.status(500).send("Koneksi ke API Laravel bermasalah.");
    }
});


// --- ROUTE LOGIN --- 
app.get('/login', (req, res) => {
    res.render('login');
});

app.post('/auth/login', async (req, res) => {
    try {
        const response = await fetch('http://127.0.0.1:8000/api/login', {
            method: 'POST',
            headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(req.body)
        });

        const result = await response.json();

        if (response.ok) {
            userToken = result.token; 
            currentUser = result.user; // Simpan objek user (termasuk nama)
            res.redirect('/transaction'); 
        } else {
            res.redirect('/login?error=password');
        }
    } catch (error) {
        res.status(500).send("Koneksi bermasalah.");
    }
});

// Redirect route '/' ke '/transaction' agar otomatis masuk ke kasir
app.get('/', (req, res) => {
    res.redirect('/transaction');
});

// --- ROUTE KASIR (HANYA BOLEH ADA SATU) ---
app.get('/transaction', async (req, res) => {
    // 1. Cek jika belum login
    if (!userToken) return res.redirect('/login');

    try {
        // 2. Ambil data menu dari API Laravel
        const response = await fetch('http://127.0.0.1:8000/api/menus', {
            headers: { 
                'Authorization': `Bearer ${userToken}`, 
                'Accept': 'application/json' 
            }
        });

        const result = await response.json();

        // 3. RENDER view dan kirim data 'menus' DAN 'user'
        // Kunci perbaikan: pastikan 'user' dikirim ke sini!
        res.render('transaction', { 
            menus: result.data || [], 
            user: currentUser 
        });

    } catch (error) {
        console.error("Gagal memuat halaman transaksi:", error);
        // Tetap kirim objek kosong agar EJS tidak error 'not defined'
        res.render('transaction', { menus: [], user: null }); 
    }
});

app.post('/process-transaction', async (req, res) => {
    try {
        const payload = {
            ...req.body,
            user_id: currentUser.id // ID Kasir yang sedang login
        };
        const response = await fetch('http://127.0.0.1:8000/api/transactions', {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${userToken}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify(req.body) // Meneruskan seluruh body dari frontend
        });

        const result = await response.json();
        res.json(result);
    } catch (error) {
        res.status(500).json({ success: false, message: "Koneksi ke Laravel gagal" });
    }
});


app.get('/api-member-search', async (req, res) => {
    try {
        const phone = req.query.phone;
        // Pastikan URL API Laravel benar
        const response = await fetch(`http://127.0.0.1:8000/api/members/search?phone=${phone}`, {
            headers: { 
                'Authorization': `Bearer ${userToken}`, // Token kasir yang sedang login
                'Accept': 'application/json' 
            }
        });

        const result = await response.json();
        res.json(result); 
    } catch (error) {
        console.error("Fetch Error:", error);
        res.status(500).json({ success: false, message: "Koneksi ke API Laravel gagal" });
    }
});

app.get('/members', async (req, res) => {
    let membersList = [];
    
    try {
        console.log("1. Mencoba menghubungi Laravel..."); // LOG
        const response = await fetch('http://127.0.0.1:8000/api/members', {
            headers: { 
                'Accept': 'application/json',
                'Authorization': `Bearer ${userToken}` 
            }
        });

        console.log("2. Status dari Laravel:", response.status); // LOG: Harusnya 200

        // Kita baca sebagai text dulu untuk melihat isinya (HTML atau JSON?)
        const textData = await response.text();
        console.log("3. Isi respon Laravel (Cuplikan):", textData.substring(0, 100)); // LOG

        // Coba ubah text jadi JSON
        const result = JSON.parse(textData);
        
        // Logika pengambilan data
        membersList = result.data || result || [];
        console.log("4. Berhasil dapat data:", membersList.length, "member"); // LOG

    } catch (error) {
        console.error("!!! GAGAL !!! Penyebab:", error.message);
    }

    res.render('member', { 
        members: membersList, 
        user: currentUser 
    });
});

app.post('/members/store', async (req, res) => {
    // Cek Login
    if (!userToken) return res.status(401).json({ success: false, message: "Sesi habis" });

    try {
        // Kirim data ke Laravel lewat Pintu API
        const response = await fetch('http://127.0.0.1:8000/api/members', {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${userToken}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(req.body) // Kirim inputan (name, phone, email)
        });

        const result = await response.json();

        if (response.ok) {
            // Sukses
            res.json({ success: true });
        } else {
            // Gagal (Misal: No HP kembar atau validasi error)
            res.json({ success: false, message: result.message || "Gagal menyimpan member." });
        }

    } catch (error) {
        console.error("Error Simpan Member:", error);
        res.status(500).json({ success: false, message: "Terjadi kesalahan server." });
    }
});

// Logout
app.get('/logout', (req, res) => {
    userToken = null;
    res.redirect('/login');
});

app.listen(3000, () => console.log('Node running on http://127.0.0.1:3000'));