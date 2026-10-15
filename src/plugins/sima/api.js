// src/plugins/sima/api.js
const SIMA_API_URL = "https://sima.usm.ac.id/index.php/api";

const HEADERS = {
    'Content-Type': 'application/json',
    'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 11)'
};

async function callSimaApi(endpoint, method, token, bodyData = null) {
    const url = `${SIMA_API_URL}${endpoint}`;
    const headers = { ...HEADERS };
    if (token) headers['Authorization'] = token;

    const options = { method, headers };
    if (bodyData) options.body = JSON.stringify(bodyData);

    // console.log(`\n[DEBUG SIMA API] 🌐 Request -> ${method} ${url}`);
    // console.log(`[DEBUG SIMA API] 📋 Headers:`, JSON.stringify(headers, null, 2));
    // console.log(`[DEBUG SIMA API] 📦 Body Sent:`, JSON.stringify(bodyData, null, 2));

    try {
        const response = await fetch(url, options);
        const responseText = await response.text();

        // console.log(`[DEBUG SIMA API] 📥 Response Status: ${response.status} ${response.statusText}`);
        // console.log(`[DEBUG SIMA API] 📄 Raw Response Text:`, responseText);

        if (!response.ok) {
            if (response.status === 401 || response.status === 403) throw new Error('TOKEN_INVALID');
            throw new Error(`HTTP_${response.status}`);
        }

        let data;
        try {
            data = JSON.parse(responseText);
        } catch (e) {
            throw new Error('INVALID_JSON');
        }

        if (data?.status === "401" || data?.message?.toLowerCase().includes('token')) {
            throw new Error('TOKEN_INVALID');
        }

        return data;
    } catch (error) {
        console.error(`[DEBUG SIMA API ERROR] ${endpoint}: ${error.message}`);
        throw error;
    }
}

async function loginSia(username, password) {
    return await callSimaApi('/login/sia', 'PATCH', null, { username, password });
}

async function getJadwalHariIni(token, kodeKhusus) {
    const res = await callSimaApi('/presensi/hari_ini/get', 'PUT', token, { kode_khusus: kodeKhusus });
    return res?.result || null;
}

async function pressPresensi(token, idPresensi, idJadwal, kodeKhusus, koordinat = "-6.9825,110.4091") {
    const cleanKodeKhusus = String(kodeKhusus).replace(/\./g, '');
    const body = {
        id_presensi: String(idPresensi),
        id_jadwal: String(idJadwal),
        kode_khusus: cleanKodeKhusus,
        koordinat: koordinat
    };

    // console.log("[DEBUG PRESS] 📤 Payload yang dikirim ke /presensi/hari_ini/press:", JSON.stringify(body, null, 2));
    
    const res = await callSimaApi('/presensi/hari_ini/press', 'PATCH', token, body);
    
    // console.log("[DEBUG PRESS] 📥 Respons mentah dari server:", JSON.stringify(res, null, 2));
    return res;
}

module.exports = { loginSia, getJadwalHariIni, pressPresensi };