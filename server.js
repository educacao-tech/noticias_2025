const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs').promises;
const path = require('path');
const { constants } = require('fs');
const crypto = require('crypto');
const { exec, execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

const app = express();
const PORT = process.env.PORT || 3001;
const SECRET_KEY = process.env.JWT_SECRET || 'chave_temporaria_desenvolvimento';
const USERS_FILE = path.join(__dirname, 'users.json');
const NEWS_FILE = path.join(__dirname, 'news.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const BACKUPS_DIR = path.join(__dirname, 'backups');
const PUBLIC_UPLOADS_BASE = process.env.PUBLIC_UPLOADS_BASE || 'https://educacao-tech.github.io/noticias_2025/uploads';
const LEGACY_RAW_UPLOADS_BASE = 'https://raw.githubusercontent.com/educacao-tech/noticias_2025/main/uploads';

// Converte caminhos locais (/uploads/...) ou raw.githubusercontent.com em URLs do GitHub Pages
// (mesmo domínio educacao-tech.github.io, evitando bloqueios de firewall/rede em raw.githubusercontent.com).
function toPublicUploadUrl(url) {
    if (!url || typeof url !== 'string') return url;
    const trimmed = url.trim();
    if (trimmed.startsWith('/uploads/')) {
        return `${PUBLIC_UPLOADS_BASE}/${trimmed.slice('/uploads/'.length)}`;
    }
    if (trimmed.startsWith('uploads/')) {
        return `${PUBLIC_UPLOADS_BASE}/${trimmed.slice('uploads/'.length)}`;
    }
    if (trimmed.startsWith(`${LEGACY_RAW_UPLOADS_BASE}/`)) {
        return `${PUBLIC_UPLOADS_BASE}/${trimmed.slice(LEGACY_RAW_UPLOADS_BASE.length + 1)}`;
    }
    return trimmed;
}

app.use(cors({ origin: true, credentials: true }));
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

// Servir arquivos estáticos de upload de imagens com cache HTTP de 7 dias
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d', etag: true }));

// Cache em memória do banco de notícias (invalidado/atualizado automaticamente em saveNewsFile)
let newsMemoryCache = null;

async function getCachedNews() {
    if (Array.isArray(newsMemoryCache)) return newsMemoryCache;
    try {
        const data = await fs.readFile(NEWS_FILE, 'utf8');
        if (!data || data.trim() === '') {
            newsMemoryCache = [];
            return newsMemoryCache;
        }
        newsMemoryCache = JSON.parse(data);
        return newsMemoryCache;
    } catch (err) {
        if (err.code === 'ENOENT') {
            newsMemoryCache = [];
            return newsMemoryCache;
        }
        throw err;
    }
}

// Helper para inicializar arquivo de notícias e migrações
async function initNewsFile() {
    try {
        await fs.mkdir(UPLOADS_DIR, { recursive: true });
        await fs.mkdir(BACKUPS_DIR, { recursive: true });

        await fs.access(NEWS_FILE, constants.F_OK);
        const data = await fs.readFile(NEWS_FILE, 'utf8');
        if (!data || data.trim() === '') return;

        let json = JSON.parse(data);
        let changed = false;

        const migratedJson = json.map(item => {
            if (!item.id) {
                item.id = crypto.randomUUID();
                changed = true;
            }
            if (item.published === undefined) {
                item.published = true;
                changed = true;
            }
            if (!item.category) {
                item.category = 'Educação Básica';
                changed = true;
            }
            if (item.views === undefined) {
                item.views = Math.floor(Math.random() * 150) + 30; // Inicializa com acessos razoáveis
                changed = true;
            }
            if (!item.gallery) {
                item.gallery = [];
                changed = true;
            }
            if (!item.reactions || typeof item.reactions !== 'object') {
                item.reactions = { love: Math.floor(Math.random() * 18) + 4, clap: Math.floor(Math.random() * 15) + 3, idea: Math.floor(Math.random() * 12) + 2, party: Math.floor(Math.random() * 10) + 1 };
                changed = true;
            }
            if (item.publishAt === undefined) {
                item.publishAt = null;
                changed = true;
            }
            const publicImg = toPublicUploadUrl(item.imageUrl);
            if (publicImg !== item.imageUrl) {
                item.imageUrl = publicImg;
                changed = true;
            }
            if (Array.isArray(item.gallery)) {
                const publicGallery = item.gallery.map(toPublicUploadUrl);
                if (publicGallery.some((u, idx) => u !== item.gallery[idx])) {
                    item.gallery = publicGallery;
                    changed = true;
                }
            }
            return item;
        });

        if (changed) {
            await saveNewsFile(migratedJson);
            console.log('📦 Banco de notícias atualizado com IDs, categorias, status e URLs públicas de imagens.');
        }
    } catch (err) {
        if (err.code !== 'ENOENT') console.error('Erro ao inicializar notícias:', err);
    }
}

// Salva news.json e sincroniza news-data.js para suporte a visualização direta (file:///)
async function saveNewsFile(news) {
    const normalized = Array.isArray(news) ? news.map(item => ({
        ...item,
        imageUrl: toPublicUploadUrl(item.imageUrl),
        gallery: Array.isArray(item.gallery) ? item.gallery.map(toPublicUploadUrl) : []
    })) : news;

    const jsonStr = JSON.stringify(normalized, null, 4);
    newsMemoryCache = Array.isArray(normalized) ? normalized : null;
    await fs.writeFile(NEWS_FILE, jsonStr, 'utf8');
    try {
        const jsContent = `var EMBEDDED_NEWS = ${jsonStr};\nif (typeof window !== 'undefined') window.EMBEDDED_NEWS = EMBEDDED_NEWS;\nif (typeof module !== 'undefined' && module.exports) module.exports = EMBEDDED_NEWS;\n`;
        await fs.writeFile(path.join(__dirname, 'news-data.js'), jsContent, 'utf8');
    } catch (_) {}
}

// Backup automático de segurança do banco news.json
async function backupNewsDatabase() {
    try {
        await fs.mkdir(BACKUPS_DIR, { recursive: true });
        const data = await fs.readFile(NEWS_FILE, 'utf8');
        const now = new Date();
        const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const backupPath = path.join(BACKUPS_DIR, `news_${timestamp}.json`);
        await fs.writeFile(backupPath, data, 'utf8');

        // Limita a 30 backups para não ocupar disco
        const files = await fs.readdir(BACKUPS_DIR);
        const jsonBackups = files.filter(f => f.startsWith('news_') && f.endsWith('.json')).sort();
        if (jsonBackups.length > 30) {
            for (let i = 0; i < jsonBackups.length - 30; i++) {
                await fs.unlink(path.join(BACKUPS_DIR, jsonBackups[i]));
            }
        }
    } catch (err) {
        console.warn('Aviso: falha ao gerar backup automático:', err.message);
    }
}

// Validador de URL seguro (aceita URLs completas e relativas de upload, ou '#' para notícias locais/galeria)
function isValidURL(string) {
    if (!string || typeof string !== 'string') return false;
    if (string === '#' || string === '') return true;
    if (string.startsWith('/uploads/') || string.startsWith('uploads/')) return true;
    try {
        const parsed = new URL(string);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'data:';
    } catch (_) {
        return false;
    }
}

// Helper para ler usuários
async function getUsers() {
    try {
        const data = await fs.readFile(USERS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (err) {
        return [];
    }
}

// Middleware de Proteção contra Força Bruta (Rate Limiting no Login)
const loginAttempts = new Map();
function rateLimitLogin(req, res, next) {
    const ip = req.ip || req.connection.remoteAddress || 'ip';
    const now = Date.now();
    const entry = loginAttempts.get(ip) || { count: 0, firstAttempt: now };

    if (now - entry.firstAttempt > 60000) {
        entry.count = 0;
        entry.firstAttempt = now;
    }

    if (entry.count >= 5) {
        const waitSec = Math.ceil((60000 - (now - entry.firstAttempt)) / 1000);
        return res.status(429).json({
            message: `Muitas tentativas incorretas. Por segurança, aguarde ${waitSec} segundos.`
        });
    }

    req.recordFailedLogin = () => {
        entry.count++;
        loginAttempts.set(ip, entry);
    };

    req.resetFailedLogin = () => {
        loginAttempts.delete(ip);
    };

    next();
}

// Middleware de autenticação JWT
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: 'Token não fornecido' });

    jwt.verify(token, SECRET_KEY, (err, user) => {
        if (err) return res.status(403).json({ message: 'Token inválido ou expirado' });
        req.user = user;
        next();
    });
}

/* ========================================================
   Rotas de Autenticação e Usuários
   ======================================================== */

// Login com rate limiter
app.post('/api/login', rateLimitLogin, async (req, res) => {
    const { username, password } = req.body;
    const users = await getUsers();
    const user = users.find(u => u.username === username);

    if (user) {
        const isMatch = await bcrypt.compare(password, user.password);
        if (isMatch) {
            req.resetFailedLogin();
            const token = jwt.sign({ id: user.id, username: user.username }, SECRET_KEY, { expiresIn: '30d' });
            return res.json({ token, username: user.username });
        }
        req.recordFailedLogin();
        console.warn(`[Login] Senha incorreta para o usuário: "${username}"`);
    } else {
        req.recordFailedLogin();
        console.warn(`[Login] Usuário não encontrado: "${username}"`);
    }

    res.status(401).json({ message: 'Credenciais inválidas' });
});

// Verifica se o token salvo ainda é válido
app.get('/api/verify-token', authenticateToken, (req, res) => {
    res.json({ valid: true, username: req.user.username });
});

// Alterar senha do usuário logado
app.post('/api/change-password', authenticateToken, async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    
    if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ message: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }

    const users = await getUsers();
    const user = users.find(u => u.id === req.user.id);
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Senha atual incorreta' });

    user.password = await bcrypt.hash(newPassword, 10);
    await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 4), 'utf8');
    res.json({ message: 'Senha alterada com sucesso!' });
});

// Listar todos os usuários (Protegido - omite as senhas)
app.get('/api/users', authenticateToken, async (req, res) => {
    try {
        const users = await getUsers();
        const safeUsers = users.map(u => ({ id: u.id, username: u.username }));
        res.json(safeUsers);
    } catch (err) {
        res.status(500).json({ message: 'Erro ao listar usuários' });
    }
});

// Criar novo usuário (Protegido)
app.post('/api/users', authenticateToken, async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password || password.length < 6) {
            return res.status(400).json({ message: 'Usuário e senha com pelo menos 6 caracteres são obrigatórios.' });
        }

        const users = await getUsers();
        if (users.some(u => u.username.toLowerCase() === username.trim().toLowerCase())) {
            return res.status(400).json({ message: 'Já existe um usuário com esse nome.' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = {
            id: crypto.randomUUID(),
            username: username.trim(),
            password: hashedPassword
        };

        users.push(newUser);
        await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 4), 'utf8');

        res.status(201).json({ message: 'Usuário criado com sucesso!', user: { id: newUser.id, username: newUser.username } });
    } catch (err) {
        console.error('Erro ao criar usuário:', err);
        res.status(500).json({ message: 'Erro ao criar usuário' });
    }
});

// Excluir usuário (Protegido)
app.delete('/api/users', authenticateToken, async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return res.status(400).json({ message: 'ID do usuário é obrigatório.' });

        if (req.user && req.user.id === id) {
            return res.status(400).json({ message: 'Você não pode excluir o seu próprio usuário logado.' });
        }

        let users = await getUsers();
        if (users.length <= 1) {
            return res.status(400).json({ message: 'Não é possível excluir o único administrador do sistema.' });
        }

        const initialLen = users.length;
        users = users.filter(u => u.id !== id);
        if (users.length === initialLen) {
            return res.status(404).json({ message: 'Usuário não encontrado.' });
        }

        await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 4), 'utf8');
        res.json({ message: 'Usuário excluído com sucesso!' });
    } catch (err) {
        console.error('Erro ao excluir usuário:', err);
        res.status(500).json({ message: 'Erro interno ao excluir usuário' });
    }
});

/* ========================================================
   Upload Físico de Imagens para /uploads
   ======================================================== */
app.post('/api/upload', authenticateToken, async (req, res) => {
    try {
        const { image } = req.body;
        if (!image) return res.status(400).json({ message: 'Nenhuma imagem enviada.' });

        // Valida e decodifica base64
        const matches = image.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!matches) {
            return res.status(400).json({ message: 'Formato de imagem inválido. Envie uma imagem válida.' });
        }

        const rawExt = matches[1].toLowerCase();
        const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
        const buffer = Buffer.from(matches[2], 'base64');
        const filename = `news_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
        
        await fs.mkdir(UPLOADS_DIR, { recursive: true });
        await fs.writeFile(path.join(UPLOADS_DIR, filename), buffer);

        console.log(`📸 Imagem salva no disco: /uploads/${filename}`);
        res.json({ url: `/uploads/${filename}`, message: 'Imagem enviada com sucesso!' });
    } catch (err) {
        console.error('Erro no upload de imagem:', err);
        res.status(500).json({ message: 'Falha ao salvar a imagem no servidor.' });
    }
});

/* ========================================================
   Rotas de Notícias (CRUD)
   ======================================================== */

// Listar notícias (Pública para visitantes; aceita ?all=true para o painel admin)
app.get('/api/news', async (req, res) => {
    try {
        const json = await getCachedNews();

        // Se req.query.all === 'true' (painel administrativo), retorna todas
        if (req.query.all === 'true') {
            res.set('Cache-Control', 'no-store');
            return res.json(json);
        }

        // Para o portal público de visitantes: oculta despublicadas e agendadas para o futuro
        const now = new Date();
        const visible = json.filter(item => {
            if (item.published === false) return false;
            if (item.publishAt && new Date(item.publishAt) > now) return false;
            return true;
        });

        res.set('Cache-Control', 'public, max-age=30');
        res.json(visible);
    } catch (err) {
        console.error('❌ Erro ao ler news.json:', err);
        res.status(500).json({ message: 'Erro ao carregar notícias' });
    }
});


// Registrar visualização de notícia (Anônimo e público)
const recentViewsMap = new Map();
app.post('/api/news/view', async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return res.status(400).json({ message: 'ID da notícia obrigatório.' });

        const ip = req.ip || req.connection.remoteAddress || 'ip';
        const key = `${ip}_${id}`;
        const now = Date.now();

        // Evita contabilizar acessos múltiplos do mesmo IP em menos de 5 minutos
        if (recentViewsMap.has(key) && (now - recentViewsMap.get(key) < 5 * 60 * 1000)) {
            return res.json({ message: 'Visualização já computada recentemente.' });
        }
        recentViewsMap.set(key, now);

        const data = await fs.readFile(NEWS_FILE, 'utf8');
        let news = JSON.parse(data || '[]');
        const index = news.findIndex(n => n.id === id);

        if (index !== -1) {
            news[index].views = (news[index].views || 0) + 1;
            await saveNewsFile(news);
            return res.json({ id, views: news[index].views });
        }

        res.status(404).json({ message: 'Notícia não encontrada.' });
    } catch (err) {
        res.status(500).json({ message: 'Erro ao registrar visualização.' });
    }
});

// Criar notícia (Protegida)

// Registrar reação de emoji em notícia (Anônimo e público)
app.post('/api/news/react', async (req, res) => {
    try {
        const { id, reaction } = req.body;
        const allowed = ['love', 'clap', 'idea', 'party'];
        if (!id || !reaction || !allowed.includes(reaction)) {
            return res.status(400).json({ message: 'Parâmetros de reação inválidos.' });
        }

        const data = await fs.readFile(NEWS_FILE, 'utf8');
        let news = JSON.parse(data || '[]');
        const index = news.findIndex(n => n.id === id);
        if (index === -1) {
            return res.status(404).json({ message: 'Notícia não encontrada.' });
        }

        if (!news[index].reactions) {
            news[index].reactions = { love: 0, clap: 0, idea: 0, party: 0 };
        }
        news[index].reactions[reaction] = (news[index].reactions[reaction] || 0) + 1;

        await saveNewsFile(news);
        res.json({ id, reactions: news[index].reactions });
    } catch (err) {
        console.error('Erro ao registrar reação:', err);
        res.status(500).json({ message: 'Erro ao registrar reação.' });
    }
});

// Extrai ID de vídeo do YouTube (suporta watch?v=, youtu.be/, shorts/, embed/, live/)
function extractYouTubeId(url) {
    if (!url || typeof url !== 'string') return null;
    const match = url.trim().match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
}

app.post('/api/news', authenticateToken, async (req, res) => {
    try {
        const newArticle = req.body;

        // Se a capa estiver vazia mas houver galeria, usa a 1ª foto da galeria como capa
        if (!newArticle.imageUrl && Array.isArray(newArticle.gallery) && newArticle.gallery.length > 0) {
            newArticle.imageUrl = newArticle.gallery[0];
        }

        // Se a capa ainda estiver vazia e houver vídeo do YouTube, usa a miniatura do vídeo
        if (!newArticle.imageUrl && newArticle.videoUrl) {
            const ytId = extractYouTubeId(newArticle.videoUrl);
            if (ytId) newArticle.imageUrl = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
        }

        // Link da matéria é opcional (se vazio, assume '#' para abrir galeria no portal)
        newArticle.link = (newArticle.link && newArticle.link.trim()) ? newArticle.link.trim() : '#';

        const requiredFields = ['title', 'description', 'date', 'imageUrl'];
        const missingFields = requiredFields.filter(f => !newArticle[f]);
        if (missingFields.length > 0) {
            return res.status(400).json({ message: `Campos obrigatórios ausentes: ${missingFields.join(', ')}` });
        }

        if (!isValidURL(newArticle.link) || !isValidURL(newArticle.imageUrl)) {
            return res.status(400).json({ message: 'As URLs de link ou imagem são inválidas.' });
        }

        // Backup preventivo antes de gravar
        await backupNewsDatabase();

        let news = [];
        try {
            const fileData = await fs.readFile(NEWS_FILE, 'utf8');
            news = fileData ? JSON.parse(fileData) : [];
        } catch (_) {
            news = [];
        }

        const articleWithId = {
            id: crypto.randomUUID(),
            title: newArticle.title.trim(),
            link: newArticle.link.trim(),
            imageUrl: newArticle.imageUrl.trim(),
            date: newArticle.date,
            displayDate: newArticle.displayDate ? newArticle.displayDate.trim() : newArticle.date,
            description: newArticle.description.trim(),
            readMoreText: newArticle.readMoreText ? newArticle.readMoreText.trim() : 'Leia Mais',
            instagramLink: newArticle.instagramLink ? newArticle.instagramLink.trim() : '',
            videoUrl: newArticle.videoUrl ? newArticle.videoUrl.trim() : '',
            altText: newArticle.altText ? newArticle.altText.trim() : '',
            category: newArticle.category ? newArticle.category.trim() : 'Educação Básica',
            featured: Boolean(newArticle.featured),
            inCarousel: newArticle.inCarousel !== false,
            published: newArticle.published !== false,
            views: typeof newArticle.views === 'number' ? newArticle.views : 0,
            gallery: Array.isArray(newArticle.gallery) ? newArticle.gallery : [],
            publishAt: newArticle.publishAt || null,
            reactions: newArticle.reactions || { love: 0, clap: 0, idea: 0, party: 0 }
        };

        // Adiciona no topo
        news.unshift(articleWithId);

        await saveNewsFile(news);
        console.log(`✅ Notícia "${articleWithId.title}" criada por ${req.user.username}`);
        res.status(201).json({ message: 'Notícia criada com sucesso!', article: articleWithId });
    } catch (err) {
        console.error('Erro ao salvar notícia:', err);
        res.status(500).json({ message: 'Erro interno ao salvar a notícia' });
    }
});

// Alterar notícia existente (Protegida)
app.put('/api/news', authenticateToken, async (req, res) => {
    try {
        const updatedArticle = req.body;
        if (!updatedArticle.id) {
            return res.status(400).json({ message: 'ID da notícia não fornecido para atualização.' });
        }

        if (!updatedArticle.imageUrl && Array.isArray(updatedArticle.gallery) && updatedArticle.gallery.length > 0) {
            updatedArticle.imageUrl = updatedArticle.gallery[0];
        }
        if (!updatedArticle.imageUrl && updatedArticle.videoUrl) {
            const ytId = extractYouTubeId(updatedArticle.videoUrl);
            if (ytId) updatedArticle.imageUrl = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
        }

        updatedArticle.link = (updatedArticle.link && updatedArticle.link.trim()) ? updatedArticle.link.trim() : '#';

        if (!isValidURL(updatedArticle.link) || !isValidURL(updatedArticle.imageUrl)) {
            return res.status(400).json({ message: 'As URLs fornecidas para atualização são inválidas.' });
        }

        // Backup preventivo
        await backupNewsDatabase();

        const fileData = await fs.readFile(NEWS_FILE, 'utf8');
        let news = JSON.parse(fileData || '[]');

        const index = news.findIndex(n => n.id === updatedArticle.id);
        if (index === -1) {
            return res.status(404).json({ message: 'Notícia não encontrada para atualização.' });
        }

        news[index] = {
            ...news[index],
            ...updatedArticle,
            published: updatedArticle.published !== false,
            featured: Boolean(updatedArticle.featured),
            inCarousel: updatedArticle.inCarousel !== undefined ? Boolean(updatedArticle.inCarousel) : (news[index].inCarousel !== false),
            videoUrl: updatedArticle.videoUrl !== undefined ? String(updatedArticle.videoUrl || '').trim() : (news[index].videoUrl || ''),
            views: updatedArticle.views !== undefined ? updatedArticle.views : (news[index].views || 0),
            gallery: Array.isArray(updatedArticle.gallery) ? updatedArticle.gallery : (news[index].gallery || []),
            publishAt: updatedArticle.publishAt !== undefined ? updatedArticle.publishAt : (news[index].publishAt || null),
            reactions: updatedArticle.reactions || news[index].reactions || { love: 0, clap: 0, idea: 0, party: 0 }
        };

        await saveNewsFile(news);
        console.log(`🔄 Notícia "${updatedArticle.title}" atualizada por ${req.user.username}`);
        res.json({ message: 'Notícia atualizada com sucesso!', article: news[index] });
    } catch (err) {
        console.error('Erro ao atualizar notícia:', err);
        res.status(500).json({ message: 'Erro interno ao atualizar a notícia' });
    }
});

// Excluir notícia (Protegida)
app.delete('/api/news', authenticateToken, async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return res.status(400).json({ message: 'ID da notícia não informado.' });

        await backupNewsDatabase();

        const fileData = await fs.readFile(NEWS_FILE, 'utf8');
        let news = JSON.parse(fileData || '[]');

        const initialLength = news.length;
        news = news.filter(n => n.id !== id);

        if (news.length === initialLength) {
            return res.status(404).json({ message: 'Notícia não encontrada para exclusão.' });
        }

        await saveNewsFile(news);
        console.log(`🗑️ Notícia ID ${id} excluída por ${req.user.username}`);
        res.json({ message: 'Notícia excluída com sucesso!' });
    } catch (err) {
        console.error('Erro ao excluir notícia:', err);
        res.status(500).json({ message: 'Erro interno ao excluir a notícia' });
    }
});

/* ========================================================
   #1 + #6 Publicação Sincronizada nos 2 Repositórios (Portal + Carrossel)
   ======================================================== */
const CAROUSEL_REPO_DIR = process.env.CAROUSEL_REPO_DIR || path.resolve(__dirname, '..', 'meu-carrossel-google-sites');

async function syncCarouselRepository(stamp) {
    try {
        await fs.access(CAROUSEL_REPO_DIR, constants.F_OK);
    } catch (_) {
        return { found: false, synced: false };
    }

    const carouselOpts = { cwd: CAROUSEL_REPO_DIR, timeout: 30000 };
    try {
        const newsContent = await fs.readFile(NEWS_FILE, 'utf8');
        await fs.writeFile(path.join(CAROUSEL_REPO_DIR, 'news.json'), newsContent, 'utf8');

        await execFileAsync('git', ['add', 'news.json'], carouselOpts);
        const { stdout: statusOut } = await execFileAsync('git', ['status', '--porcelain', 'news.json'], carouselOpts);
        let committed = false;

        if (statusOut && statusOut.trim().length > 0) {
            await execFileAsync('git', ['commit', '-m', `Sincronizar news.json via Painel Admin (${stamp})`], carouselOpts);
            committed = true;
        }

        const { stdout: pushOut, stderr: pushErr } = await execFileAsync('git', ['push', 'origin', 'main'], carouselOpts);
        const combined = `${pushOut || ''}\n${pushErr || ''}`.trim();
        const pushed = committed || !/Everything up-to-date/i.test(combined);
        return { found: true, synced: true, pushed };
    } catch (err) {
        console.warn('⚠️ Aviso ao sincronizar repositório do carrossel:', err.stderr || err.message);
        return { found: true, synced: false, error: (err.stderr || err.message || '').split('\n')[0] };
    }
}

app.post('/api/publish-github', authenticateToken, async (req, res) => {
    try {
        const gitOpts = { cwd: __dirname, timeout: 30000 };
        const now = new Date();
        const stamp = now.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

        // 1. Garante que news.json e news-data.js estão sincronizados e com URLs públicas
        try {
            const raw = await fs.readFile(NEWS_FILE, 'utf8');
            if (raw && raw.trim()) {
                await saveNewsFile(JSON.parse(raw));
            }
        } catch (_) {}

        await execFileAsync('git', ['add', 'news.json', 'news-data.js', 'uploads'], gitOpts);

        const { stdout: statusOut } = await execFileAsync('git', ['status', '--porcelain', 'news.json', 'news-data.js', 'uploads'], gitOpts);
        let portalCommitted = false;

        if (statusOut && statusOut.trim().length > 0) {
            const msg = `Publicacao via Painel Admin (${stamp})`;
            await execFileAsync('git', ['commit', '-m', msg], gitOpts);
            portalCommitted = true;
        }

        const { stdout: pushOut, stderr: pushErr } = await execFileAsync('git', ['push', 'origin', 'main'], gitOpts);
        const combined = `${pushOut || ''}\n${pushErr || ''}`.trim();
        const portalPushed = portalCommitted || !/Everything up-to-date/i.test(combined);

        // 2. Sincroniza automaticamente o news.json do repositório irmão (meu-carrossel-google-sites)
        const carouselResult = await syncCarouselRepository(stamp);

        if (!portalPushed && (!carouselResult.found || !carouselResult.pushed)) {
            return res.json({
                published: false,
                message: 'Portal e Carrossel já estão 100% atualizados no GitHub! Nenhuma alteração pendente.'
            });
        }

        let message = 'Publicado com sucesso no GitHub!';
        if (carouselResult.found && carouselResult.synced) {
            message = 'Portal de Notícias e Carrossel do Google Sites publicados e sincronizados com sucesso!';
        } else if (carouselResult.found && !carouselResult.synced) {
            message = 'Portal publicado no GitHub! (Aviso: não foi possível sincronizar o repositório local do carrossel.)';
        }

        console.log(`🚀 Publicação sincronizada concluída por ${req.user.username} | Carrossel:`, carouselResult);
        res.json({ published: true, message, carousel: carouselResult });
    } catch (err) {
        console.error('❌ Erro ao publicar no GitHub:', err);
        const detail = (err.stderr || err.message || 'Falha ao executar git push.').trim();
        res.status(500).json({
            message: `Não foi possível publicar no GitHub: ${detail.split('\n')[0]}`
        });
    }
});

/* ========================================================
   #6 Importador Automático por Link (Prefeitura de Batatais & Open Graph)
   ======================================================== */
function decodeHtmlEntities(str) {
    if (!str) return '';
    return str
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&aacute;/g, 'á').replace(/&Aacute;/g, 'Á')
        .replace(/&agrave;/g, 'à').replace(/&Agrave;/g, 'À')
        .replace(/&acirc;/g, 'â').replace(/&Acirc;/g, 'Â')
        .replace(/&atilde;/g, 'ã').replace(/&Atilde;/g, 'Ã')
        .replace(/&eacute;/g, 'é').replace(/&Eacute;/g, 'É')
        .replace(/&ecirc;/g, 'ê').replace(/&Ecirc;/g, 'Ê')
        .replace(/&iacute;/g, 'í').replace(/&Iacute;/g, 'Í')
        .replace(/&oacute;/g, 'ó').replace(/&Oacute;/g, 'Ó')
        .replace(/&ocirc;/g, 'ô').replace(/&Ocirc;/g, 'Ô')
        .replace(/&otilde;/g, 'õ').replace(/&Otilde;/g, 'Õ')
        .replace(/&uacute;/g, 'ú').replace(/&Uacute;/g, 'Ú')
        .replace(/&ccedil;/g, 'ç').replace(/&Ccedil;/g, 'Ç')
        .replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
        .replace(/&ldquo;|&rdquo;/g, '"').replace(/&lsquo;|&rsquo;/g, "'")
        .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
        .replace(/\s+/g, ' ')
        .trim();
}

function inferPortalCategory(text) {
    const t = (text || '').toLowerCase();
    if (t.includes('alimentação') || t.includes('merenda') || t.includes('cardápio') || t.includes('agricultura familiar')) return 'Alimentação Escolar';
    if (t.includes('prêmio') || t.includes('premiação') || t.includes('reconhecimento') || t.includes('medalha') || t.includes('ouro') || t.includes('destaque')) return 'Premiações';
    if (t.includes('tecnologia') || t.includes('inovação') || t.includes('robótica') || t.includes('projeto') || t.includes('oficina')) return 'Projetos & Inovação';
    if (t.includes('festival') || t.includes('fórum') || t.includes('evento') || t.includes('cerimônia') || t.includes('feira') || t.includes('semana')) return 'Eventos';
    if (t.includes('educação') || t.includes('escola') || t.includes('aluno') || t.includes('professor') || t.includes('matrícula') || t.includes('alfabetização') || t.includes('creche') || t.includes('emeb')) return 'Educação Básica';
    return 'Geral';
}

app.post('/api/import-url', authenticateToken, async (req, res) => {
    try {
        const { url } = req.body || {};
        if (!url || typeof url !== 'string') {
            return res.status(400).json({ message: 'Informe a URL da notícia para importar.' });
        }

        let parsed;
        try {
            parsed = new URL(url.trim());
        } catch (_) {
            return res.status(400).json({ message: 'URL inválida. Cole um endereço completo (https://...).' });
        }

        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return res.status(400).json({ message: 'Protocolo não permitido.' });
        }

        const host = parsed.hostname.toLowerCase();
        if (host === 'localhost' || host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.')) {
            return res.status(400).json({ message: 'Endereços locais não são permitidos.' });
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        const response = await fetch(parsed.href, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PortalEducacaoBatatais/1.0)' }
        });
        clearTimeout(timer);

        if (!response.ok) {
            return res.status(502).json({ message: `O site retornou erro HTTP ${response.status}.` });
        }

        const html = await response.text();

        const getMeta = (prop) => {
            const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
            const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
            const m = html.match(re1) || html.match(re2);
            return m ? decodeHtmlEntities(m[1]) : '';
        };

        // 1. Título
        let title = getMeta('og:title') || getMeta('twitter:title');
        if (!title) {
            const h1 = html.match(/<h1[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)
                || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
                || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
            if (h1) title = decodeHtmlEntities(h1[1].replace(/<[^>]+>/g, ' '));
        }
        title = title.replace(/\s*[-|–]\s*Prefeitura.*$/i, '').trim();

        // 2. Imagem de capa
        let imageUrl = getMeta('og:image') || getMeta('twitter:image');
        if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
            try { imageUrl = new URL(imageUrl, parsed.origin).href; } catch (_) {}
        }

        // 3. Data (DD/MM/AAAA -> YYYY-MM-DD)
        let date = '';
        const dateMatch = html.match(/class=["'][^"']*date[^"']*["'][^>]*>[\s\S]*?(\d{2})\/(\d{2})\/(\d{4})/i)
            || html.match(/(\d{2})\/(\d{2})\/(20\d{2})/);
        if (dateMatch) {
            date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
        } else {
            const isoMeta = getMeta('article:published_time');
            if (isoMeta && /^\d{4}-\d{2}-\d{2}/.test(isoMeta)) {
                date = isoMeta.slice(0, 10);
            } else {
                date = new Date().toISOString().slice(0, 10);
            }
        }

        // 4. Descrição / Texto da matéria (tenta extrair parágrafos de .internal-news .content)
        let description = '';
        const contentMatch = html.match(/<div[^>]+class=["'][^"']*\bcontent\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*(?:<div[^>]+class=["'][^"']*(?:gallery|share-news))/i);
        if (contentMatch) {
            const paragraphs = [...contentMatch[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
                .map(m => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')))
                .filter(p => p.length > 20);
            if (paragraphs.length > 0) {
                description = paragraphs.slice(0, 6).join('\n\n');
            }
        }
        if (!description) {
            description = getMeta('og:description') || getMeta('description') || '';
        }

        // 5. Galeria de fotos extras (se houver .gallery-container no site da Prefeitura)
        const gallery = [];
        const gallerySection = html.match(/<div[^>]+class=["'][^"']*gallery-container[^"']*["'][^>]*>([\s\S]*?)<\/section>|<div[^>]+class=["'][^"']*gallery-container[^"']*["'][^>]*>([\s\S]*?)<div[^>]+class=["'][^"']*share-news/i);
        if (gallerySection) {
            const block = gallerySection[1] || gallerySection[2] || '';
            const hrefMatches = [...block.matchAll(/<a[^>]+href=["']([^"']+\.(?:jpe?g|png|webp))["']/gi)];
            for (const m of hrefMatches) {
                try {
                    const abs = new URL(m[1], parsed.origin).href;
                    if (abs !== imageUrl && !gallery.includes(abs)) {
                        gallery.push(abs);
                    }
                } catch (_) {}
            }
        }

        const category = inferPortalCategory(`${title} ${description}`);

        res.json({
            title,
            description,
            imageUrl,
            date,
            category,
            gallery: gallery.slice(0, 12),
            link: parsed.href
        });
    } catch (err) {
        console.error('❌ Erro ao importar URL:', err);
        res.status(500).json({ message: 'Não foi possível ler os dados dessa página. Verifique o link e tente novamente.' });
    }
});

/* ========================================================
   #2 Radar Automático de Notícias da Prefeitura (Categoria Educação)
   ======================================================== */
function normalizeTextKey(str) {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeUrlKey(url) {
    if (!url || typeof url !== 'string') return '';
    return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
}

app.get('/api/radar-batatais', authenticateToken, async (req, res) => {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);

        const body = new URLSearchParams({
            act: 'procurar',
            category: '5', // Categoria 5 = Educação no portal batatais.sp.gov.br
            pesquisar_noticias: ''
        });

        const response = await fetch('https://www.batatais.sp.gov.br/noticias', {
            method: 'POST',
            signal: controller.signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; PortalEducacaoBatatais/1.0)',
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: body.toString()
        });
        clearTimeout(timer);

        if (!response.ok) {
            return res.status(502).json({ message: `O site da Prefeitura retornou HTTP ${response.status}.` });
        }

        const html = await response.text();

        // Lê notícias já cadastradas no portal para detectar duplicatas
        let existingNews = [];
        try {
            const raw = await fs.readFile(NEWS_FILE, 'utf8');
            existingNews = raw ? JSON.parse(raw) : [];
        } catch (_) {
            existingNews = [];
        }

        const existingLinks = new Set(existingNews.map(n => normalizeUrlKey(n.link)).filter(Boolean));
        const existingTitles = existingNews.map(n => normalizeTextKey(n.title)).filter(Boolean);

        // Divide o HTML por cada card de notícia (<div class="card flex-row"...)
        const cardBlocks = html.split(/<div[^>]+class=["'][^"']*card\s+flex-row[^"']*["'][^>]*>/i).slice(1);
        const items = [];
        const seenLinks = new Set();

        for (const block of cardBlocks) {
            const titleMatch = block.match(/<h5[^>]*class=["'][^"']*card-title[^"']*["'][^>]*>([\s\S]*?)<\/h5>/i);
            const subtitleMatch = block.match(/<h6[^>]*class=["'][^"']*card-subtitle[^"']*["'][^>]*>([\s\S]*?)<\/h6>/i);
            const dateMatch = block.match(/<span[^>]*class=["'][^"']*card-date[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
            const imgMatch = block.match(/<img[^>]+src=["']([^"']+)["']/i);
            const linkMatch = block.match(/<a[^>]+href=["']([^"']+)["'][^>]*class=["'][^"']*stretched-link[^"']*["']/i)
                || block.match(/<a[^>]+class=["'][^"']*stretched-link[^"']*["'][^>]*href=["']([^"']+)["']/i);

            if (!titleMatch || !linkMatch) continue;

            const title = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, ' '));
            const summary = subtitleMatch ? decodeHtmlEntities(subtitleMatch[1].replace(/<[^>]+>/g, ' ')) : '';
            const rawDate = dateMatch ? decodeHtmlEntities(dateMatch[1].replace(/<[^>]+>/g, ' ')) : '';
            let isoDate = new Date().toISOString().slice(0, 10);
            const dm = rawDate.match(/(\d{2})\/(\d{2})\/(\d{4})/);
            if (dm) isoDate = `${dm[3]}-${dm[2]}-${dm[1]}`;

            let link = linkMatch[1].trim();
            if (!/^https?:\/\//i.test(link)) {
                link = `https://www.batatais.sp.gov.br/${link.replace(/^\/+/, '')}`;
            }

            const normLink = normalizeUrlKey(link);
            if (seenLinks.has(normLink)) continue;
            seenLinks.add(normLink);

            let imageUrl = imgMatch ? imgMatch[1].trim() : '';
            if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
                imageUrl = `https://www.batatais.sp.gov.br/${imageUrl.replace(/^\/+/, '')}`;
            }

            const normTitle = normalizeTextKey(title);
            const alreadyImported = existingLinks.has(normLink) ||
                existingTitles.some(et => et === normTitle || (normTitle.length > 25 && (et.includes(normTitle.slice(0, 32)) || normTitle.includes(et.slice(0, 32)))));

            items.push({
                title,
                summary,
                date: isoDate,
                displayDate: rawDate || isoDate,
                imageUrl,
                link,
                category: inferPortalCategory(`${title} ${summary}`),
                alreadyImported
            });
        }

        const newCount = items.filter(i => !i.alreadyImported).length;
        console.log(`🔄 Radar Batatais consultado por ${req.user.username}: ${items.length} matérias (${newCount} novas)`);
        res.json({
            totalFound: items.length,
            newCount,
            items
        });
    } catch (err) {
        console.error('❌ Erro no Radar Batatais:', err);
        res.status(500).json({ message: 'Não foi possível consultar o site da Prefeitura no momento.' });
    }
});

// Rota de atalho para o painel administrativo
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

// Servir arquivos estáticos da raiz
app.use(express.static(path.join(__dirname, '.')));

const server = app.listen(PORT, async () => {
    await initNewsFile();
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);

    if (process.env.OPEN_BROWSER_ON_START === 'true') {
        const lockPath = path.join(__dirname, '.browser_lock');
        try {
            await fs.access(lockPath, constants.F_OK);
        } catch (_) {
            console.log('🌐 Abrindo o navegador...');
            const url = `http://localhost:${PORT}`;
            const start = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd /c start' : 'xdg-open';
            exec(`${start} ${url}`);
            await fs.writeFile(lockPath, 'opened');
        }
    }
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.error(`\n❌ A porta ${PORT} já está em uso por outro processo em execução.`);
        console.error(`👉 Para liberar a porta no PowerShell, execute:\n   Stop-Process -Id (Get-NetTCPConnection -LocalPort ${PORT}).OwningProcess -Force\n`);
    } else {
        console.error('❌ Erro no servidor:', err);
    }
});
