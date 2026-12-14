const API_BASE = (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ? ''
    : 'http://localhost:3001';

const Admin = {
    API_URL: `${API_BASE}/api/news`,
    LOGIN_URL: `${API_BASE}/api/login`,
    PASSWORD_URL: `${API_BASE}/api/change-password`,
    USERS_URL: `${API_BASE}/api/users`,
    UPLOAD_URL: `${API_BASE}/api/upload`,

    allNews: [],
    currentGallery: [],
    filteredNews: [],
    currentPage: 1,
    itemsPerPage: 10,
    currentSort: 'date-desc',
    currentCategory: 'all',
    currentStatus: 'all',

    init() {
        this.initTheme();
        this.setupPasswordVisibilityToggles();
        this.setupImagePreview();
        this.setupLivePreview();
        this.setupDragAndDrop();
        this.setupKeyboardShortcuts();
        this.setupGalleryUpload();
        this.setupAutoSave();

        const token = localStorage.getItem('auth_token');
        if (token && !this.isTokenExpired(token)) {
            this.showContent();
            this.loadNews();
            this.setupPasswordStrength();
            this.setupSearch();
            this.setupCSVImport();
        } else if (token) {
            localStorage.removeItem('auth_token');
            this.showToast('Sua sessão expirou. Faça login novamente para continuar.', 'info', 4500);
        }
    },

    isTokenExpired(token) {
        try {
            const parts = token.split('.');
            if (parts.length !== 3) return true;
            const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
            if (!payload.exp) return false;
            return Date.now() >= payload.exp * 1000;
        } catch (_) {
            return true;
        }
    },

    handleExpiredSession() {
        localStorage.removeItem('auth_token');
        this.showToast('Sua sessão expirou. Faça login novamente.', 'error', 3500);
        setTimeout(() => location.reload(), 1800);
    },

    /* ================= Tema Claro / Escuro ================= */
    initTheme() {
        const savedTheme = localStorage.getItem('theme') || 
            (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        this.applyTheme(savedTheme);

        const themeBtn = document.getElementById('theme-toggle');
        if (themeBtn) {
            themeBtn.addEventListener('click', () => {
                const current = document.documentElement.getAttribute('data-theme') || 'light';
                const next = current === 'dark' ? 'light' : 'dark';
                this.applyTheme(next);
            });
        }
    },

    applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);

        const iconSlot = document.getElementById('theme-icon-slot');
        const textSlot = document.getElementById('theme-text-slot');
        if (iconSlot) iconSlot.textContent = theme === 'dark' ? '☀️' : '🌙';
        if (textSlot) textSlot.textContent = theme === 'dark' ? 'Claro' : 'Escuro';
    },

    /* ================= Autenticação ================= */
    fillDemoCredentials() {
        const u = document.getElementById('username');
        const p = document.getElementById('password');
        if (u) u.value = 'admin';
        if (p) p.value = '123';
        this.showToast('Credenciais preenchidas!', 'info', 2000);
    },

    async login(event) {
        if (event) event.preventDefault();

        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        const btnLogin = document.getElementById('btn-login');

        if (!username || !password) {
            this.showToast('Por favor, preencha todos os campos.', 'error');
            return;
        }

        if (btnLogin) {
            btnLogin.disabled = true;
            btnLogin.textContent = 'Acessando...';
        }

        try {
            const response = await fetch(this.LOGIN_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            if (response.ok) {
                const data = await response.json();
                localStorage.setItem('auth_token', data.token);
                localStorage.setItem('auth_username', data.username || username);

                this.showContent();
                await this.loadNews();
                this.setupPasswordStrength();
                this.setupSearch();
                this.setupCSVImport();
                this.showToast(`Bem-vindo(a), ${username}!`, 'success');
            } else {
                let msg = 'Credenciais inválidas. Verifique usuário e senha.';
                try {
                    const data = await response.json();
                    if (data && data.message) msg = data.message;
                } catch (_) {}
                this.showToast(msg, 'error');

                const card = document.querySelector('.login-card');
                if (card) {
                    card.classList.add('shake-animation');
                    setTimeout(() => card.classList.remove('shake-animation'), 600);
                }
            }
        } catch (error) {
            console.error('Erro no login:', error);
            this.showToast('Erro ao conectar com o servidor na porta 3001.', 'error');
        } finally {
            if (btnLogin) {
                btnLogin.disabled = false;
                btnLogin.textContent = 'Entrar no Painel';
            }
        }
    },

    logout() {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_username');
        this.showToast('Sessão encerrada.', 'info', 1500);
        setTimeout(() => location.reload(), 500);
    },

    showContent() {
        const loginSec = document.getElementById('login-section');
        const adminContent = document.getElementById('admin-content');
        if (loginSec) loginSec.classList.add('hidden');
        if (adminContent) adminContent.classList.remove('hidden');

        const savedUser = localStorage.getItem('auth_username') || 'admin';
        const badge = document.getElementById('current-username-badge');
        if (badge) badge.textContent = savedUser;
    },

    async loadNews() {
        try {
            const token = localStorage.getItem('auth_token');
            const res = await fetch(`${this.API_URL}?all=true`, {
                headers: token ? { 'Authorization': `Bearer ${token}` } : {}
            });
            if (!res.ok) {
                throw new Error(`Erro ${res.status}: ${res.statusText}`);
            }
            const data = await res.json();
            this.allNews = Array.isArray(data) ? data : [];
            this.applySortAndFilter();
        } catch (error) {
            console.error('Erro ao carregar notícias:', error);
            this.showToast('Erro ao carregar notícias do servidor.', 'error');
        }
    },

    setupGalleryUpload() {
        const input = document.getElementById('gallery-file-input');
        if (!input) return;
        input.addEventListener('change', async (e) => {
            if (e.target.files && e.target.files.length) {
                await this.handleMultipleImageFiles(e.target.files);
                input.value = '';
            }
        });
    },

    toggleUrlInput() {
        const container = document.getElementById('url-input-container');
        if (!container) return;
        container.classList.toggle('hidden');
        if (!container.classList.contains('hidden')) {
            const input = document.getElementById('manual-image-url');
            if (input) input.focus();
        }
    },

    addManualPhotoUrl() {
        const input = document.getElementById('manual-image-url');
        const url = (input?.value || '').trim();

        if (!url) {
            this.showToast('Por favor, cole a URL da imagem.', 'error');
            return;
        }

        if (!this.isValidURL(url)) {
            this.showToast('URL inválida. O link deve começar com http:// ou https://', 'error');
            return;
        }

        const urlInput = document.getElementById('imageUrl');
        const currentCover = (urlInput?.value || '').trim();

        if (!currentCover) {
            urlInput.value = url;
            this.showToast('Foto definida como Capa Principal!', 'success', 2000);
        } else {
            this.currentGallery.push(url);
            this.showToast('Nova foto adicionada à Galeria!', 'success', 2000);
        }

        if (input) input.value = '';
        this.renderGalleryPreviews();
        this.updateLivePreview();
    },

    copyPhotoLink(url) {
        if (!url) return;
        const fullUrl = url.startsWith('/') ? `${window.location.origin}${url}` : url;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(fullUrl).then(() => {
                this.showToast('📋 Link da foto copiado com sucesso!', 'success', 2000);
            }).catch(() => {
                prompt('Copie o link da foto:', fullUrl);
            });
        } else {
            prompt('Copie o link da foto:', fullUrl);
        }
    },

    setAsCover(index) {
        if (index < 0 || index >= this.currentGallery.length) return;
        const urlInput = document.getElementById('imageUrl');
        const currentCover = (urlInput?.value || '').trim();
        const newCover = this.currentGallery[index];

        if (currentCover) {
            this.currentGallery[index] = currentCover;
        } else {
            this.currentGallery.splice(index, 1);
        }

        if (urlInput) urlInput.value = newCover;
        this.renderGalleryPreviews();
        this.updateLivePreview();
        this.showToast('Nova foto definida como Capa Principal!', 'success', 2000);
    },

    removeCoverPhoto() {
        const urlInput = document.getElementById('imageUrl');
        if (this.currentGallery && this.currentGallery.length > 0) {
            const nextCover = this.currentGallery.shift();
            if (urlInput) urlInput.value = nextCover;
            this.showToast('Capa removida. A próxima foto da galeria virou a nova capa!', 'info', 2500);
        } else {
            if (urlInput) urlInput.value = '';
            this.showToast('Foto de capa removida.', 'info', 1500);
        }
        this.renderGalleryPreviews();
        this.updateLivePreview();
    },

    removeGalleryPhoto(index) {
        if (index < 0 || index >= this.currentGallery.length) return;
        this.currentGallery.splice(index, 1);
        this.renderGalleryPreviews();
        this.updateLivePreview();
        this.showToast('Foto removida da galeria.', 'info', 1500);
    },

    renderGalleryPreviews() {
        const container = document.getElementById('gallery-previews');
        if (!container) return;
        container.innerHTML = '';

        const coverUrl = (document.getElementById('imageUrl')?.value || '').trim();
        const gallery = this.currentGallery || [];
        const totalCount = (coverUrl ? 1 : 0) + gallery.length;

        const badge = document.getElementById('gallery-counter-badge');
        if (badge) {
            badge.textContent = `${totalCount} ${totalCount === 1 ? 'imagem' : 'imagens'}${gallery.length > 0 ? ` (1 capa + ${gallery.length} galeria)` : ''}`;
        }

        // 1. Card da Foto de Capa
        if (coverUrl) {
            const coverCard = document.createElement('div');
            coverCard.className = 'admin-photo-card is-cover';
            coverCard.style.cssText = 'position: relative; width: 115px; height: 125px; border-radius: 8px; overflow: hidden; border: 2px solid #27ae60; box-shadow: 0 2px 8px rgba(39,174,96,0.25); background: var(--card-bg-color); display: flex; flex-direction: column;';
            coverCard.innerHTML = `
                <div style="position: relative; flex: 1; overflow: hidden;">
                    <img src="${coverUrl}" alt="Foto de Capa" onerror="this.src='https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=300&q=80'" style="width: 100%; height: 100%; object-fit: cover; display: block;">
                    <span style="position: absolute; top: 3px; left: 3px; background: #27ae60; color: #fff; font-size: 0.65rem; font-weight: 700; padding: 2px 5px; border-radius: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.3);">
                        ⭐ Capa
                    </span>
                    <button type="button" title="Remover Capa" onclick="Admin.removeCoverPhoto()" style="position: absolute; top: 3px; right: 3px; background: rgba(0,0,0,0.65); color: #fff; border: none; border-radius: 50%; width: 22px; height: 22px; font-size: 11px; cursor: pointer; display: flex; align-items: center; justify-content: center;">
                        ✕
                    </button>
                </div>
                <div style="display: flex; border-top: 1px solid var(--border-color);">
                    <button type="button" onclick="Admin.copyPhotoLink('${coverUrl}')" title="Copiar link desta foto" style="flex: 1; border: none; background: var(--card-bg-color); color: var(--text-color); font-size: 0.65rem; font-weight: 600; padding: 4px 2px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 2px;">
                        📋 Link
                    </button>
                    <span style="padding: 4px 6px; font-size: 0.65rem; background: #eafaf1; color: #1e8449; font-weight: 700;">
                        Principal
                    </span>
                </div>
            `;
            container.appendChild(coverCard);
        }

        // 2. Cards das Fotos Extras da Galeria
        gallery.forEach((imgUrl, index) => {
            const galCard = document.createElement('div');
            galCard.className = 'admin-photo-card';
            galCard.style.cssText = 'position: relative; width: 115px; height: 125px; border-radius: 8px; overflow: hidden; border: 1px solid var(--border-color); box-shadow: 0 2px 6px rgba(0,0,0,0.06); background: var(--card-bg-color); display: flex; flex-direction: column;';
            galCard.innerHTML = `
                <div style="position: relative; flex: 1; overflow: hidden;">
                    <img src="${imgUrl}" alt="Foto Galeria ${index + 1}" onerror="this.src='https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=300&q=80'" style="width: 100%; height: 100%; object-fit: cover; display: block;">
                    <span style="position: absolute; top: 3px; left: 3px; background: rgba(0,0,0,0.65); color: #fff; font-size: 0.65rem; font-weight: 600; padding: 2px 5px; border-radius: 4px;">
                        Foto ${index + 2}
                    </span>
                    <button type="button" title="Remover foto da galeria" onclick="Admin.removeGalleryPhoto(${index})" style="position: absolute; top: 3px; right: 3px; background: rgba(0,0,0,0.65); color: #fff; border: none; border-radius: 50%; width: 22px; height: 22px; font-size: 11px; cursor: pointer; display: flex; align-items: center; justify-content: center;">
                        ✕
                    </button>
                </div>
                <div style="display: flex; border-top: 1px solid var(--border-color);">
                    <button type="button" onclick="Admin.copyPhotoLink('${imgUrl}')" title="Copiar link desta foto" style="flex: 1; border: none; border-right: 1px solid var(--border-color); background: var(--card-bg-color); color: var(--text-color); font-size: 0.65rem; font-weight: 600; padding: 4px 2px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 2px;">
                        📋 Link
                    </button>
                    <button type="button" onclick="Admin.setAsCover(${index})" title="Definir esta imagem como a Capa Principal" style="flex: 1; border: none; background: var(--card-bg-color); color: var(--primary-color); font-size: 0.65rem; font-weight: 700; padding: 4px 2px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 2px;">
                        ⭐ Capa
                    </button>
                </div>
            `;
            container.appendChild(galCard);
        });

        // 3. Botão "+ Adicionar Mais Fotos"
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.title = 'Adicionar mais fotos da galeria ou computador';
        addBtn.style.cssText = 'width: 115px; height: 125px; border-radius: 8px; border: 2px dashed var(--border-color); background: transparent; color: var(--light-text-color); cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 0.75rem; font-weight: 600; transition: all 0.2s ease;';
        addBtn.innerHTML = `
            <span style="font-size: 1.5rem;">➕</span>
            <span>Mais Fotos</span>
        `;
        addBtn.addEventListener('click', () => {
            const fileInput = document.getElementById('image-file-input');
            if (fileInput) fileInput.click();
        });
        container.appendChild(addBtn);
    },

    /* ================= Estatísticas / KPIs ================= */
    updateStats() {
        const totalEl = document.getElementById('stat-total-news');
        const totalViewsEl = document.getElementById('stat-total-views');
        const topViewsEl = document.getElementById('stat-top-views');
        const yearEl = document.getElementById('stat-year-news');

        if (totalEl) totalEl.textContent = this.allNews.length;

        const totalViews = this.allNews.reduce((acc, item) => acc + (parseInt(item.views, 10) || 0), 0);
        if (totalViewsEl) totalViewsEl.textContent = totalViews.toLocaleString('pt-BR');

        if (topViewsEl) {
            if (this.allNews.length > 0) {
                const sortedByViews = [...this.allNews].sort((a, b) => (b.views || 0) - (a.views || 0));
                const top = sortedByViews[0];
                topViewsEl.textContent = (top.views || 0) + ' views';
                topViewsEl.title = top.title || '';
            } else {
                topViewsEl.textContent = '0 views';
            }
        }

        const count2026 = this.allNews.filter(n => (n.date || '').startsWith('2026')).length;
        if (yearEl) yearEl.textContent = count2026;

        this.renderMetricsPanel();
    },

    renderMetricsPanel() {
        // 1. Top 5 Mais Lidas
        const topContainer = document.getElementById('admin-top-news-list');
        if (topContainer) {
            if (!this.allNews.length) {
                topContainer.innerHTML = '<p style="font-size:0.84rem;color:var(--light-text-color);">Nenhuma notícia cadastrada ainda.</p>';
            } else {
                const top5 = [...this.allNews]
                    .sort((a, b) => (b.views || 0) - (a.views || 0))
                    .slice(0, 5);
                const maxViews = Math.max(top5[0]?.views || 1, 1);

                topContainer.innerHTML = top5.map((item, idx) => {
                    const views = item.views || 0;
                    const pct = Math.max(8, Math.round((views / maxViews) * 100));
                    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`;
                    return `
                        <div class="metric-rank-item" onclick="Admin.editById('${item.id}')" title="Clique para editar: ${(item.title || '').replace(/"/g, '&quot;')}">
                            <div class="metric-rank-row">
                                <span class="metric-rank-title">${medal} ${item.title}</span>
                                <span class="metric-rank-badge">👁️ ${views.toLocaleString('pt-BR')}</span>
                            </div>
                            <div class="metric-bar-track">
                                <div class="metric-bar-fill" style="width: ${pct}%;"></div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // 2. Distribuição por Categoria
        const catContainer = document.getElementById('admin-category-stats');
        if (catContainer) {
            const counts = {};
            this.allNews.forEach(item => {
                const cat = item.category || 'Educação Básica';
                counts[cat] = (counts[cat] || 0) + 1;
            });
            const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
            const maxCat = Math.max(entries[0]?.[1] || 1, 1);

            const catColors = {
                'Educação Básica': '#7d52f1',
                'Projetos & Inovação': '#383d7f',
                'Premiações': '#efb550',
                'Alimentação Escolar': '#26e07d',
                'Eventos': '#e67e22',
                'Geral': '#7f8c8d'
            };

            catContainer.innerHTML = entries.map(([cat, count]) => {
                const pct = Math.max(10, Math.round((count / maxCat) * 100));
                const color = catColors[cat] || '#383d7f';
                const safeCat = cat.replace(/'/g, "\\'");
                return `
                    <div class="metric-cat-row" onclick="Admin.filterByCategoryFromMetric('${safeCat}')" title="Clique para filtrar por ${cat}">
                        <div class="metric-rank-row">
                            <span class="metric-rank-title">📂 ${cat}</span>
                            <span class="metric-rank-badge">${count} ${count === 1 ? 'notícia' : 'notícias'}</span>
                        </div>
                        <div class="metric-bar-track">
                            <div class="metric-bar-fill" style="width: ${pct}%; background: ${color};"></div>
                        </div>
                    </div>
                `;
            }).join('');
        }
    },

    filterByCategoryFromMetric(category) {
        const select = document.getElementById('admin-category-filter');
        if (select) {
            select.value = category;
            this.handleCategoryFilterChange();
            const toolbar = document.querySelector('.admin-toolbar-card');
            if (toolbar) toolbar.scrollIntoView({ behavior: 'smooth' });
        }
    },

    /* ================= #1 Publicação com 1 Clique no GitHub ================= */
    async publishToGitHub() {
        const btn = document.getElementById('btn-publish-github');
        const label = document.getElementById('publish-github-label');
        const token = localStorage.getItem('auth_token');
        if (!token) {
            this.showToast('Faça login novamente para publicar.', 'error');
            return;
        }

        if (btn) btn.disabled = true;
        if (label) label.textContent = 'Publicando...';

        try {
            const res = await fetch(`${API_BASE}/api/publish-github`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                }
            });
            const data = await res.json();
            if (res.status === 401 || res.status === 403) {
                this.handleExpiredSession();
                return;
            }
            if (res.ok) {
                this.showToast(`🚀 ${data.message}`, 'success', 5500);
            } else {
                this.showToast(data.message || 'Falha ao publicar no GitHub.', 'error', 6000);
            }
        } catch (err) {
            console.error('Erro ao publicar no GitHub:', err);
            this.showToast('Erro de conexão com o servidor local ao publicar.', 'error', 5000);
        } finally {
            if (btn) btn.disabled = false;
            if (label) label.textContent = 'Publicar no Site';
        }
    },

    /* ================= #6 Importador Automático por Link ================= */
    async importFromLink() {
        const linkInput = document.getElementById('link');
        const btn = document.getElementById('btn-import-url');
        const url = (linkInput?.value || '').trim();

        if (!url || !this.isValidURL(url)) {
            this.showToast('Cole um link válido (ex: https://www.batatais.sp.gov.br/noticias/...) antes de puxar os dados.', 'error', 4000);
            if (linkInput) linkInput.focus();
            return;
        }

        const token = localStorage.getItem('auth_token');
        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳ Buscando...';
        }

        try {
            const res = await fetch(`${API_BASE}/api/import-url`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ url })
            });

            const data = await res.json();
            if (res.status === 401 || res.status === 403) {
                this.handleExpiredSession();
                return;
            }
            if (!res.ok) {
                this.showToast(data.message || 'Não foi possível importar os dados deste link.', 'error', 4500);
                return;
            }

            if (data.title) document.getElementById('title').value = data.title;
            if (data.description) document.getElementById('description').value = data.description;
            if (data.category) {
                const catSelect = document.getElementById('category');
                if (catSelect) catSelect.value = data.category;
            }
            if (data.date) {
                document.getElementById('date').value = data.date;
                this.handleDateChange(data.date);
            }
            if (data.imageUrl) {
                document.getElementById('imageUrl').value = data.imageUrl;
                const imgPreview = document.getElementById('image-preview');
                if (imgPreview) {
                    imgPreview.src = data.imageUrl;
                    imgPreview.classList.add('visible');
                }
            }
            if (data.title && !document.getElementById('altText').value) {
                document.getElementById('altText').value = data.title;
            }
            if (Array.isArray(data.gallery) && data.gallery.length > 0) {
                this.currentGallery = [...data.gallery];
            }

            this.renderGalleryPreviews();
            this.updateLivePreview();
            this.showToast('✅ Dados importados com sucesso! Revise e clique em Salvar Notícia.', 'success', 4000);
        } catch (err) {
            console.error('Erro ao importar link:', err);
            this.showToast('Erro ao conectar com o servidor para importar a matéria.', 'error', 4000);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = '📥 Puxar Dados';
            }
        }
    },

    /* ================= #2 Radar Automático de Notícias da Prefeitura ================= */
    radarItems: [],

    openRadarModal() {
        const modal = document.getElementById('radar-modal');
        if (modal) modal.classList.add('visible');
        this.fetchRadarNews();
    },

    closeRadarModal() {
        const modal = document.getElementById('radar-modal');
        if (modal) modal.classList.remove('visible');
    },

    async fetchRadarNews() {
        const listEl = document.getElementById('radar-results-list');
        const summaryEl = document.getElementById('radar-summary');
        const refreshBtn = document.getElementById('btn-radar-refresh');
        const token = localStorage.getItem('auth_token');

        if (summaryEl) summaryEl.textContent = '⏳ Consultando batatais.sp.gov.br/noticias (Categoria Educação)...';
        if (listEl) listEl.innerHTML = '<div style="text-align:center;padding:30px;color:var(--light-text-color);">Buscando notícias recentes no portal oficial da Prefeitura...</div>';
        if (refreshBtn) refreshBtn.disabled = true;

        try {
            const res = await fetch(`${API_BASE}/api/radar-batatais`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.status === 401 || res.status === 403) {
                this.handleExpiredSession();
                return;
            }
            const data = await res.json();
            if (!res.ok) {
                if (summaryEl) summaryEl.textContent = '⚠️ Erro ao consultar a Prefeitura.';
                if (listEl) listEl.innerHTML = `<p style="color:#e74c3c;padding:14px;">${data.message || 'Não foi possível carregar as notícias.'}</p>`;
                return;
            }

            this.radarItems = Array.isArray(data.items) ? data.items : [];
            this.updateRadarSummary();
            this.renderRadarList();
        } catch (err) {
            console.error('Erro no Radar:', err);
            if (summaryEl) summaryEl.textContent = '❌ Erro de conexão com o servidor local.';
            if (listEl) listEl.innerHTML = '<p style="color:#e74c3c;padding:14px;">Certifique-se de que o servidor (npm start) está em execução.</p>';
        } finally {
            if (refreshBtn) refreshBtn.disabled = false;
        }
    },

    renderRadarList() {
        const listEl = document.getElementById('radar-results-list');
        if (!listEl) return;

        const onlyNew = document.getElementById('radar-only-new')?.checked;
        const visible = this.radarItems
            .map((item, idx) => ({ item, idx }))
            .filter(({ item }) => !onlyNew || !item.alreadyImported);

        if (visible.length === 0) {
            listEl.innerHTML = `
                <div style="text-align:center;padding:34px 16px;color:var(--light-text-color);">
                    <div style="font-size:2rem;margin-bottom:8px;">🎉</div>
                    <strong>Nenhuma novidade pendente!</strong><br>
                    <small>Desmarque "Mostrar somente novas" acima se quiser ver as matérias já cadastradas.</small>
                </div>
            `;
            return;
        }

        const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=400&q=80';
        listEl.innerHTML = visible.map(({ item, idx }) => `
            <div class="radar-item-card ${item.alreadyImported ? 'is-existing' : 'is-new'}">
                <img src="${item.imageUrl || fallbackImg}" alt="" class="radar-item-thumb" onerror="this.onerror=null; this.src='${fallbackImg}'">
                <div class="radar-item-body">
                    <div class="radar-item-meta">
                        ${item.alreadyImported
                            ? '<span class="radar-badge-done">✅ Já no portal</span>'
                            : '<span class="radar-badge-new">✨ Nova na Prefeitura</span>'}
                        <span>📅 ${item.displayDate}</span>
                        <span>📂 ${item.category}</span>
                        <a href="${item.link}" target="_blank" rel="noopener noreferrer" style="color:var(--primary-color);font-weight:600;text-decoration:none;">Ver original ↗</a>
                    </div>
                    <h4 class="radar-item-title">${item.title}</h4>
                    <p class="radar-item-summary">${item.summary || ''}</p>
                </div>
                <div class="radar-item-actions">
                    ${item.alreadyImported ? '' : `
                        <button type="button" class="btn-radar-quick" onclick="Admin.quickImportFromRadar(${idx}, this)" title="Puxa o texto completo + galeria e já salva no portal">
                            ⚡ Importar e Salvar
                        </button>
                    `}
                    <button type="button" class="btn-radar-review" onclick="Admin.reviewFromRadar(${idx})" title="Abre no formulário para revisar ou editar antes de salvar">
                        ✏️ Revisar antes
                    </button>
                </div>
            </div>
        `).join('');
    },

    formatBrazilianDisplayDate(isoDate) {
        if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate || '';
        const [year, month, day] = isoDate.slice(0, 10).split('-');
        const months = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        const mName = months[parseInt(month, 10) - 1] || month;
        return `${day} de ${mName} de ${year}`;
    },

    async quickImportFromRadar(index, btnEl) {
        const item = this.radarItems[index];
        if (!item) return;

        const token = localStorage.getItem('auth_token');
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = '⏳ Importando...';
        }

        try {
            // 1. Busca o texto completo + galeria da matéria
            const importRes = await fetch(`${API_BASE}/api/import-url`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ url: item.link })
            });

            if (importRes.status === 401 || importRes.status === 403) {
                this.handleExpiredSession();
                return;
            }

            const full = importRes.ok ? await importRes.json() : {};
            const finalDate = full.date || item.date;

            const articlePayload = {
                title: full.title || item.title,
                link: item.link,
                imageUrl: full.imageUrl || item.imageUrl,
                date: finalDate,
                displayDate: this.formatBrazilianDisplayDate(finalDate),
                description: full.description || item.summary || item.title,
                category: full.category || item.category || 'Educação Básica',
                altText: full.title || item.title,
                readMoreText: 'Leia Mais',
                gallery: Array.isArray(full.gallery) ? full.gallery : [],
                featured: false,
                inCarousel: true,
                published: true
            };

            // 2. Salva diretamente no portal
            const saveRes = await fetch(this.API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(articlePayload)
            });

            if (!saveRes.ok) {
                const errData = await saveRes.json().catch(() => ({}));
                this.showToast(errData.message || 'Erro ao salvar notícia importada.', 'error');
                if (btnEl) {
                    btnEl.disabled = false;
                    btnEl.textContent = '⚡ Importar e Salvar';
                }
                return;
            }

            item.alreadyImported = true;
            this.updateRadarSummary();
            this.renderRadarList();
            await this.loadNews();
            this.showToast(`✅ "${articlePayload.title}" importada e salva! Clique em "🚀 Publicar no Site" quando quiser enviar ao ar.`, 'success', 5000);
        } catch (err) {
            console.error('Erro ao importar do Radar:', err);
            this.showToast('Erro de conexão ao importar notícia.', 'error');
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.textContent = '⚡ Importar e Salvar';
            }
        }
    },

    updateRadarSummary() {
        const newCount = this.radarItems.filter(i => !i.alreadyImported).length;
        const existingCount = this.radarItems.length - newCount;
        const summaryEl = document.getElementById('radar-summary');
        if (summaryEl) {
            summaryEl.innerHTML = newCount > 0
                ? `✨ <strong>${newCount} ${newCount === 1 ? 'nova notícia encontrada' : 'novas notícias encontradas'}</strong> (${existingCount} já cadastradas)`
                : `✅ Tudo em dia! Todas as ${this.radarItems.length} notícias recentes de Educação já estão no portal.`;
        }
        const batchBtn = document.getElementById('btn-radar-import-all');
        if (batchBtn) {
            if (newCount > 0) {
                batchBtn.textContent = `⚡ Importar Todas (${newCount})`;
                batchBtn.classList.remove('hidden');
            } else {
                batchBtn.classList.add('hidden');
            }
        }
    },

    async importAllNewFromRadar() {
        const pending = this.radarItems
            .map((item, idx) => ({ item, idx }))
            .filter(({ item }) => !item.alreadyImported);

        if (pending.length === 0) {
            this.showToast('Todas as notícias já estão importadas!', 'info', 2500);
            return;
        }

        const token = localStorage.getItem('auth_token');
        const batchBtn = document.getElementById('btn-radar-import-all');
        const refreshBtn = document.getElementById('btn-radar-refresh');
        const progressBox = document.getElementById('radar-batch-progress');
        const progressText = document.getElementById('radar-batch-text');
        const progressPct = document.getElementById('radar-batch-percent');
        const progressFill = document.getElementById('radar-batch-fill');

        if (batchBtn) { batchBtn.disabled = true; batchBtn.textContent = '⏳ Importando...'; }
        if (refreshBtn) refreshBtn.disabled = true;
        if (progressBox) progressBox.classList.remove('hidden');

        let importedCount = 0;
        let failedCount = 0;

        for (let i = 0; i < pending.length; i++) {
            const { item } = pending[i];
            const pct = Math.round((i / pending.length) * 100);
            if (progressText) progressText.textContent = `Importando ${i + 1} de ${pending.length}: ${item.title.slice(0, 52)}...`;
            if (progressPct) progressPct.textContent = `${pct}%`;
            if (progressFill) progressFill.style.width = `${pct}%`;

            try {
                const importRes = await fetch(`${API_BASE}/api/import-url`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ url: item.link })
                });

                if (importRes.status === 401 || importRes.status === 403) {
                    this.handleExpiredSession();
                    return;
                }

                const full = importRes.ok ? await importRes.json() : {};
                const finalDate = full.date || item.date;

                const articlePayload = {
                    title: full.title || item.title,
                    link: item.link,
                    imageUrl: full.imageUrl || item.imageUrl,
                    date: finalDate,
                    displayDate: this.formatBrazilianDisplayDate(finalDate),
                    description: full.description || item.summary || item.title,
                    category: full.category || item.category || 'Educação Básica',
                    altText: full.title || item.title,
                    readMoreText: 'Leia Mais',
                    gallery: Array.isArray(full.gallery) ? full.gallery : [],
                    featured: false,
                    inCarousel: true,
                    published: true
                };

                const saveRes = await fetch(this.API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify(articlePayload)
                });

                if (saveRes.ok) {
                    item.alreadyImported = true;
                    importedCount++;
                } else {
                    failedCount++;
                }
            } catch (_) {
                failedCount++;
            }
        }

        if (progressText) progressText.textContent = `✅ Concluído! ${importedCount} ${importedCount === 1 ? 'notícia importada' : 'notícias importadas'}${failedCount ? ` (${failedCount} falharam)` : ''}.`;
        if (progressPct) progressPct.textContent = '100%';
        if (progressFill) progressFill.style.width = '100%';

        if (batchBtn) batchBtn.disabled = false;
        if (refreshBtn) refreshBtn.disabled = false;

        this.updateRadarSummary();
        this.renderRadarList();
        await this.loadNews();

        this.showToast(
            `⚡ ${importedCount} ${importedCount === 1 ? 'notícia importada' : 'notícias importadas'} com sucesso! Clique em "🚀 Publicar no Site" para enviar ao ar.`,
            'success',
            5500
        );

        setTimeout(() => {
            if (progressBox) progressBox.classList.add('hidden');
        }, 3500);
    },

    async reviewFromRadar(index) {
        const item = this.radarItems[index];
        if (!item) return;

        this.closeRadarModal();
        this.openNewsModal(false);
        const linkInput = document.getElementById('link');
        if (linkInput) linkInput.value = item.link;
        await this.importFromLink();
    },

    

    handlePageSizeChange() {
        const select = document.getElementById('admin-page-size-select');
        if (!select) return;

        if (select.value === 'all') {
            this.itemsPerPage = Math.max(this.filteredNews.length, 1);
        } else {
            this.itemsPerPage = parseInt(select.value, 10) || 10;
        }
        this.currentPage = 1;
        this.renderNewsList();
    },

    applySortAndFilter() {
        const searchInput = document.getElementById('admin-search-input');
        const term = searchInput ? searchInput.value.toLowerCase().trim() : '';

        this.filteredNews = this.allNews.filter(item => {
            // Filtro por termo
            const matchesSearch = !term || 
                (item.title || '').toLowerCase().includes(term) || 
                (item.description || '').toLowerCase().includes(term) ||
                (item.displayDate || '').toLowerCase().includes(term);

            // Filtro por categoria
            const matchesCategory = this.currentCategory === 'all' || 
                (item.category || 'Educação Básica') === this.currentCategory;

            // Filtro por status
            let matchesStatus = true;
            if (this.currentStatus === 'published') {
                matchesStatus = item.published !== false;
            } else if (this.currentStatus === 'draft') {
                matchesStatus = item.published === false;
            } else if (this.currentStatus === 'featured') {
                matchesStatus = Boolean(item.featured);
            } else if (this.currentStatus === 'carousel') {
                matchesStatus = item.inCarousel !== false && item.published !== false;
            } else if (this.currentStatus === 'scheduled') {
                matchesStatus = Boolean(item.publishAt && new Date(item.publishAt) > new Date());
            }

            return matchesSearch && matchesCategory && matchesStatus;
        });

        // Ordenação
        this.filteredNews.sort((a, b) => {
            const dateA = a.date || '';
            const dateB = b.date || '';
            const titleA = (a.title || '').toLowerCase();
            const titleB = (b.title || '').toLowerCase();

            switch (this.currentSort) {
                case 'views-desc':
                    return (b.views || 0) - (a.views || 0);
                case 'date-asc':
                    return dateA.localeCompare(dateB);
                case 'title-asc':
                    return titleA.localeCompare(titleB);
                case 'title-desc':
                    return titleB.localeCompare(titleA);
                case 'date-desc':
                default:
                    return dateB.localeCompare(dateA);
            }
        });

        this.currentPage = 1;
        this.updateStats();
        this.renderNewsList();
    },

    setupSearch() {
        const searchInput = document.getElementById('admin-search-input');
        const clearBtn = document.getElementById('btn-clear-search');
        if (!searchInput) return;

        searchInput.addEventListener('input', () => {
            if (clearBtn) {
                clearBtn.classList.toggle('visible', searchInput.value.length > 0);
            }
            this.applySortAndFilter();
        });
    },

    clearSearch() {
        const searchInput = document.getElementById('admin-search-input');
        const clearBtn = document.getElementById('btn-clear-search');
        if (searchInput) {
            searchInput.value = '';
            searchInput.focus();
        }
        if (clearBtn) clearBtn.classList.remove('visible');
        this.applySortAndFilter();
    },

    /* ================= Renderização da Lista ================= */
    renderNewsList() {
        const list = document.getElementById('admin-news-items');
        if (!list) return;
        list.innerHTML = '';

        if (this.filteredNews.length === 0) {
            list.innerHTML = `
                <div class="empty-state-card">
                    <div class="empty-state-icon">🔍</div>
                    <div class="empty-state-title">Nenhuma notícia encontrada com esses filtros</div>
                    <p>Tente ajustar a busca ou os seletores de categoria e status.</p>
                </div>
            `;
            this.renderPaginationControls();
            return;
        }

        const start = (this.currentPage - 1) * this.itemsPerPage;
        const end = start + this.itemsPerPage;
        const pageItems = this.filteredNews.slice(start, end);

        pageItems.forEach(item => {
            const card = document.createElement('article');
            card.className = 'admin-card-item';
            card.dataset.newsId = item.id;

            const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=400&q=80';
            const viewsBadge = `
                <span class="badge-views-admin" style="font-size: 0.75rem; background: var(--background-color); color: var(--text-secondary); padding: 2px 8px; border-radius: 12px; border: 1px solid var(--border-color);">
                    👁️ ${(item.views || 0).toLocaleString('pt-BR')}
                </span>
            `;

            const galleryBadge = (item.gallery && item.gallery.length > 0) ? `
                <span style="font-size: 0.75rem; background: rgba(52, 152, 219, 0.15); color: #2980b9; padding: 2px 8px; border-radius: 12px; font-weight: 600;">
                    🖼️ +${item.gallery.length} fotos
                </span>
            ` : '';
            
            const instagramBadge = item.instagramLink ? `
                <a href="${item.instagramLink}" target="_blank" rel="noopener noreferrer" class="badge-instagram" title="Ver no Instagram">
                    📷 Instagram
                </a>
            ` : '';

            const videoBadge = item.videoUrl ? `
                <span style="font-size: 0.75rem; background: rgba(230, 33, 23, 0.14); color: #c0392b; padding: 2px 8px; border-radius: 12px; font-weight: 700;">
                    🎬 Vídeo
                </span>
            ` : '';

            const featuredBadge = item.featured ? `
                <span style="font-size: 0.75rem; background: #f1c40f; color: #000; padding: 2px 8px; border-radius: 12px; font-weight: 700;">
                    ⭐ Destaque 1º
                </span>
            ` : '';

            const isInCarousel = item.inCarousel !== false;
            const carouselBadge = isInCarousel ? `
                <span style="font-size: 0.75rem; background: rgba(155, 89, 182, 0.15); color: #8e44ad; padding: 2px 8px; border-radius: 12px; font-weight: 600; cursor: pointer;"
                      onclick="Admin.toggleCarousel('${item.id}', false)" title="No Carrossel automático. Clique para remover do carrossel.">
                    🎠 No Carrossel
                </span>
            ` : `
                <span style="font-size: 0.75rem; background: rgba(127, 140, 141, 0.15); color: #7f8c8d; padding: 2px 8px; border-radius: 12px; font-weight: 600; cursor: pointer;"
                      onclick="Admin.toggleCarousel('${item.id}', true)" title="Fora do Carrossel. Clique para enviar ao carrossel.">
                    🚫 Fora do Carrossel
                </span>
            `;

            const isScheduled = item.publishAt && new Date(item.publishAt) > new Date();
            const scheduledBadge = isScheduled ? `
                <span class="badge-scheduled-admin" style="font-size: 0.75rem; background: rgba(243, 156, 18, 0.15); color: #d35400; padding: 2px 8px; border-radius: 12px; font-weight: 700; border: 1px solid rgba(243, 156, 18, 0.4);">
                    ⏰ Agendada (${new Date(item.publishAt).toLocaleDateString('pt-BR')} ${new Date(item.publishAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})
                </span>
            ` : '';

            const totalReactions = (item.reactions ? (item.reactions.love || 0) + (item.reactions.clap || 0) + (item.reactions.idea || 0) + (item.reactions.party || 0) : 0);
            const reactionBadge = `
                <span style="font-size: 0.75rem; background: var(--background-color); color: var(--text-secondary); padding: 2px 8px; border-radius: 12px; border: 1px solid var(--border-color);" title="❤️ ${item.reactions?.love || 0} | 👏 ${item.reactions?.clap || 0} | 💡 ${item.reactions?.idea || 0} | 🎉 ${item.reactions?.party || 0}">
                    ❤️ ${totalReactions} reações
                </span>
            `;

            const isPublished = item.published !== false;
            const statusBadge = isPublished ? `
                <span style="font-size: 0.75rem; background: rgba(46,204,113,0.15); color: #27ae60; padding: 2px 8px; border-radius: 12px; font-weight: 600; cursor: pointer;"
                      onclick="Admin.togglePublish('${item.id}', false)" title="Clique para despublicar (mover para rascunho)">
                    🟢 Publicada
                </span>
            ` : `
                <span style="font-size: 0.75rem; background: rgba(243,156,18,0.15); color: #e67e22; padding: 2px 8px; border-radius: 12px; font-weight: 600; cursor: pointer;"
                      onclick="Admin.togglePublish('${item.id}', true)" title="Clique para publicar">
                    🟡 Rascunho
                </span>
            `;

            const categoryBadge = `
                <span style="font-size: 0.75rem; background: rgba(52,152,219,0.12); color: #2980b9; padding: 2px 8px; border-radius: 12px; font-weight: 600;">
                    📂 ${item.category || 'Educação Básica'}
                </span>
            `;

            card.innerHTML = `
                <div class="admin-card-thumb-wrapper">
                    <img src="${item.imageUrl || fallbackImg}" alt="${item.altText || item.title}" 
                         onerror="this.src='${fallbackImg}'">
                </div>
                
                <div class="admin-card-body">
                    <div class="admin-card-meta">
                        <span class="badge-meta-date">📅 ${item.displayDate || item.date || 'Sem data'}</span>
                        ${categoryBadge}
                        ${statusBadge}
                        ${carouselBadge}
                        ${featuredBadge}
                        ${viewsBadge}
                            ${reactionBadge}
                            ${scheduledBadge}
                            ${galleryBadge}
                            ${videoBadge}
                            ${instagramBadge}
                    </div>
                    <h3 class="admin-card-title">${item.title}</h3>
                    <p class="admin-card-desc">${item.description}</p>
                    <div class="admin-card-links">
                        <a href="${item.link}" target="_blank" rel="noopener noreferrer">
                            🔗 Matéria completa ↗
                        </a>
                    </div>
                </div>

                <div class="admin-card-actions">
                    <button class="btn-item-action social" onclick="Admin.copySocialPost('${item.id}')" title="Copiar post pronto com emojis, resumo, link direto e hashtags para WhatsApp/Instagram">
                        📲 Copiar Post
                    </button>
                    <button class="btn-item-action edit" onclick="Admin.editById('${item.id}')" title="Editar dados da notícia">
                        ✏️ Editar
                    </button>
                    <button class="btn-item-action view" onclick="Admin.duplicateNews('${item.id}')" title="Criar uma cópia desta notícia">
                        📑 Duplicar
                    </button>
                    <button class="btn-item-action delete" onclick="Admin.showDeleteConfirmation('${item.id}')" title="Excluir notícia">
                        🗑️ Excluir
                    </button>
                </div>
            `;
            list.appendChild(card);
        });

        this.renderPaginationControls();
    },

    renderPaginationControls() {
        const container = document.getElementById('pagination-controls');
        if (!container) return;

        const totalPages = Math.ceil(this.filteredNews.length / this.itemsPerPage);

        if (totalPages <= 1) {
            container.innerHTML = '';
            return;
        }

        let html = `
            <button class="pagination-btn" ${this.currentPage === 1 ? 'disabled' : ''} 
                onclick="Admin.changePage(${this.currentPage - 1})">◀ Anterior</button>
            <div class="pagination-numbers">
        `;

        for (let i = 1; i <= totalPages; i++) {
            html += `
                <button class="pagination-number ${i === this.currentPage ? 'active' : ''}" 
                    onclick="Admin.changePage(${i})">${i}</button>
            `;
        }

        html += `
            </div>
            <button class="pagination-btn" ${this.currentPage === totalPages ? 'disabled' : ''} 
                onclick="Admin.changePage(${this.currentPage + 1})">Próxima ▶</button>
        `;

        container.innerHTML = html;
    },

    changePage(page) {
        this.currentPage = page;
        this.renderNewsList();
        const toolbar = document.querySelector('.admin-toolbar-card');
        if (toolbar) toolbar.scrollIntoView({ behavior: 'smooth' });
    },

    /* ================= #3 Copiar Post Pronto (WhatsApp / Instagram) ================= */
    async copySocialPost(id) {
        const item = this.allNews.find(n => n.id === id);
        if (!item) return;

        const cleanDesc = (item.description || '')
            .replace(/\*\*/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        const shortDesc = cleanDesc.length > 240 ? `${cleanDesc.slice(0, 237)}...` : cleanDesc;
        const directLink = `https://educacao-tech.github.io/noticias_2025/?noticia=${encodeURIComponent(item.id)}`;
        const catTag = (item.category || 'Educacao')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9]/g, '');

        const postText = [
            `📢 *${item.title}*`,
            '',
            `📅 ${item.displayDate || item.date} | 📂 ${item.category || 'Educação Básica'}`,
            '',
            shortDesc,
            '',
            `🔗 Leia a matéria completa:`,
            directLink,
            '',
            `🏛️ Secretaria Municipal de Educação de Batatais`,
            `#EducaçãoBatatais #SMEBatatais #Batatais${catTag ? ` #${catTag}` : ''}`
        ].join('\n');

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(postText);
            } else {
                const ta = document.createElement('textarea');
                ta.value = postText;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            this.showToast('📲 Post pronto copiado! Cole no WhatsApp ou Instagram.', 'success', 3500);
        } catch (_) {
            this.showToast('Não foi possível copiar automaticamente. Tente novamente.', 'error');
        }
    },

    /* ================= Ações Rápidas (Publicar / Duplicar) ================= */
    async togglePublish(id, willPublish) {
        const article = this.allNews.find(n => n.id === id);
        if (!article) return;

        const token = localStorage.getItem('auth_token');
        const updated = { ...article, published: willPublish };

        try {
            const res = await fetch(this.API_URL, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(updated)
            });

            if (res.ok) {
                this.showToast(willPublish ? 'Notícia publicada!' : 'Notícia alterada para rascunho!', 'success', 2000);
                await this.loadNews();
            } else {
                this.showToast('Erro ao atualizar status da notícia.', 'error');
            }
        } catch (_) {
            this.showToast('Erro de conexão ao alterar status.', 'error');
        }
    },

    async toggleCarousel(id, willShowInCarousel) {
        const article = this.allNews.find(n => n.id === id);
        if (!article) return;

        const token = localStorage.getItem('auth_token');
        const updated = { ...article, inCarousel: willShowInCarousel };

        try {
            const res = await fetch(this.API_URL, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(updated)
            });

            if (res.ok) {
                this.showToast(
                    willShowInCarousel ? 'Notícia enviada para o Carrossel!' : 'Notícia removida do Carrossel!',
                    'success',
                    2200
                );
                await this.loadNews();
            } else {
                this.showToast('Erro ao atualizar exibição no carrossel.', 'error');
            }
        } catch (_) {
            this.showToast('Erro de conexão ao alterar carrossel.', 'error');
        }
    },

    duplicateNews(id) {
        const article = this.allNews.find(n => n.id === id);
        if (!article) return;

        this.openNewsModal(false);
        this.currentGallery = Array.isArray(article.gallery) ? [...article.gallery] : [];
        document.getElementById('title').value = `[CÓPIA] ${article.title}`;
        document.getElementById('link').value = article.link || '';
        document.getElementById('imageUrl').value = article.imageUrl || '';
        document.getElementById('category').value = article.category || 'Educação Básica';
        document.getElementById('featured').checked = false;
        const dupCarousel = document.getElementById('inCarousel'); if (dupCarousel) dupCarousel.checked = true;
        const dupPublish = document.getElementById('publishAt'); if (dupPublish) dupPublish.value = ''; // cópia não nasce destacada
        document.getElementById('published').checked = false; // cópia nasce como rascunho por segurança
        document.getElementById('description').value = article.description || '';
        document.getElementById('readMoreText').value = article.readMoreText || 'Leia Mais';
        document.getElementById('instagramLink').value = article.instagramLink || '';
        const dupVideo = document.getElementById('videoUrl'); if (dupVideo) dupVideo.value = article.videoUrl || '';
        document.getElementById('altText').value = article.altText || '';

        const imgPreview = document.getElementById('image-preview');
        if (imgPreview && article.imageUrl) {
            imgPreview.src = article.imageUrl;
            imgPreview.classList.add('visible');
        }

        this.renderGalleryPreviews();
        this.updateLivePreview();
        this.showToast('Notícia duplicada no formulário. Revise e salve!', 'info', 3000);
    },

    /* ================= Edição / Cadastro ================= */
    editById(id) {
        const article = this.allNews.find(n => n.id === id);
        if (!article) {
            this.showToast('Notícia não encontrada para edição', 'error');
            return;
        }

        this.openNewsModal(true);
        this.currentGallery = Array.isArray(article.gallery) ? [...article.gallery] : [];
        document.getElementById('news-id').value = article.id || '';
        document.getElementById('title').value = article.title || '';
        document.getElementById('link').value = article.link || '';
        document.getElementById('imageUrl').value = article.imageUrl || '';
        document.getElementById('category').value = article.category || 'Educação Básica';
        document.getElementById('featured').checked = Boolean(article.featured);
        const editCarousel = document.getElementById('inCarousel'); if (editCarousel) editCarousel.checked = article.inCarousel !== false;
        document.getElementById('published').checked = article.published !== false;
        document.getElementById('date').value = article.date || '';
        const publishAtInput = document.getElementById('publishAt');
        if (publishAtInput) publishAtInput.value = article.publishAt ? article.publishAt.slice(0, 16) : '';
        document.getElementById('displayDate').value = article.displayDate || '';
        document.getElementById('description').value = article.description || '';
        document.getElementById('readMoreText').value = article.readMoreText || 'Leia Mais';
        document.getElementById('instagramLink').value = article.instagramLink || '';
        const dupVideo = document.getElementById('videoUrl'); if (dupVideo) dupVideo.value = article.videoUrl || '';
        document.getElementById('altText').value = article.altText || '';

        document.getElementById('edit-mode').value = 'true';
        document.getElementById('btn-submit').textContent = 'Atualizar Notícia';

        const imgPreview = document.getElementById('image-preview');
        if (imgPreview && article.imageUrl) {
            imgPreview.src = article.imageUrl;
            imgPreview.classList.add('visible');
        }
        this.renderGalleryPreviews();
        this.updateLivePreview();
    },

    handleDateChange(dateString) {
        if (!dateString) return;
        const [year, month, day] = dateString.split('-');
        if (!year || !month || !day) return;

        const months = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        const monthIndex = parseInt(month, 10) - 1;
        const monthName = months[monthIndex] || month;

        const formatted = `${day} de ${monthName} de ${year}`;
        const displayDateInput = document.getElementById('displayDate');
        if (displayDateInput) {
            displayDateInput.value = formatted;
            this.updateLivePreview();
        }
    },

    openNewsModal(isEdit = false) {
        const modal = document.getElementById('news-modal');
        const title = document.getElementById('modal-title');
        const banner = document.getElementById('draft-autosave-banner');
        const statusEl = document.getElementById('draft-autosave-status');
        if (banner) banner.classList.add('hidden');
        if (statusEl) statusEl.classList.add('hidden');

        if (!isEdit) {
            this.resetForm();
            if (title) title.textContent = 'Adicionar Nova Notícia';
            const today = new Date().toISOString().slice(0, 10);
            const dateInput = document.getElementById('date');
            if (dateInput) {
                dateInput.value = today;
                this.handleDateChange(today);
            }
            this.checkSavedDraft();
        } else {
            if (title) title.textContent = 'Editar Notícia';
        }
        if (modal) modal.classList.add('visible');
        this.updateLivePreview();
    },

    /* ================= #5 Rascunho Automático (Auto-Save) ================= */
    DRAFT_KEY: 'admin_news_form_draft_v1',
    autoSaveTimer: null,

    setupAutoSave() {
        const form = document.getElementById('news-form');
        if (!form) return;

        const scheduleSave = () => {
            const isEdit = document.getElementById('edit-mode')?.value === 'true';
            if (isEdit) return;
            clearTimeout(this.autoSaveTimer);
            this.autoSaveTimer = setTimeout(() => this.saveDraftNow(), 600);
        };

        form.addEventListener('input', scheduleSave);
        form.addEventListener('change', scheduleSave);
    },

    saveDraftNow() {
        const isEdit = document.getElementById('edit-mode')?.value === 'true';
        if (isEdit) return;

        const titleVal = (document.getElementById('title')?.value || '').trim();
        const descVal = (document.getElementById('description')?.value || '').trim();
        const linkVal = (document.getElementById('link')?.value || '').trim();
        const imgVal = (document.getElementById('imageUrl')?.value || '').trim();

        // Só salva rascunho se o usuário já começou a preencher algo relevante
        if (!titleVal && !descVal && !linkVal && !imgVal && (!this.currentGallery || this.currentGallery.length === 0)) {
            return;
        }

        const draft = {
            title: titleVal,
            link: linkVal,
            imageUrl: imgVal,
            category: document.getElementById('category')?.value || 'Educação Básica',
            featured: Boolean(document.getElementById('featured')?.checked),
            inCarousel: document.getElementById('inCarousel') ? document.getElementById('inCarousel').checked : true,
            published: document.getElementById('published') ? document.getElementById('published').checked : true,
            date: document.getElementById('date')?.value || '',
            displayDate: document.getElementById('displayDate')?.value || '',
            description: descVal,
            readMoreText: document.getElementById('readMoreText')?.value || '',
            instagramLink: document.getElementById('instagramLink')?.value || '',
            videoUrl: document.getElementById('videoUrl')?.value || '',
            altText: document.getElementById('altText')?.value || '',
            publishAt: document.getElementById('publishAt')?.value || '',
            gallery: Array.isArray(this.currentGallery) ? this.currentGallery : [],
            savedAt: new Date().toISOString()
        };

        try {
            localStorage.setItem(this.DRAFT_KEY, JSON.stringify(draft));
            const statusEl = document.getElementById('draft-autosave-status');
            if (statusEl) {
                const timeStr = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
                statusEl.textContent = `💾 Rascunho salvo às ${timeStr}`;
                statusEl.classList.remove('hidden');
            }
        } catch (_) {}
    },

    checkSavedDraft() {
        try {
            const raw = localStorage.getItem(this.DRAFT_KEY);
            if (!raw) return;
            const draft = JSON.parse(raw);
            if (!draft || (!draft.title && !draft.description && !draft.link)) return;

            const banner = document.getElementById('draft-autosave-banner');
            const textEl = document.getElementById('draft-autosave-text');
            if (banner && textEl) {
                const timeLabel = draft.savedAt
                    ? new Date(draft.savedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
                    : '';
                const previewTitle = draft.title ? ` ("${draft.title.slice(0, 42)}${draft.title.length > 42 ? '...' : ''}")` : '';
                textEl.textContent = `Rascunho salvo automaticamente${timeLabel ? ` em ${timeLabel}` : ''}${previewTitle}.`;
                banner.classList.remove('hidden');
            }
        } catch (_) {}
    },

    restoreDraft() {
        try {
            const raw = localStorage.getItem(this.DRAFT_KEY);
            if (!raw) return;
            const draft = JSON.parse(raw);

            if (draft.title !== undefined) document.getElementById('title').value = draft.title;
            if (draft.link !== undefined) document.getElementById('link').value = draft.link;
            if (draft.imageUrl !== undefined) document.getElementById('imageUrl').value = draft.imageUrl;
            if (draft.category) document.getElementById('category').value = draft.category;
            if (document.getElementById('featured')) document.getElementById('featured').checked = Boolean(draft.featured);
            if (document.getElementById('inCarousel')) document.getElementById('inCarousel').checked = draft.inCarousel !== false;
            if (document.getElementById('published')) document.getElementById('published').checked = draft.published !== false;
            if (draft.date) document.getElementById('date').value = draft.date;
            if (draft.displayDate) document.getElementById('displayDate').value = draft.displayDate;
            if (draft.description !== undefined) document.getElementById('description').value = draft.description;
            if (draft.readMoreText !== undefined) document.getElementById('readMoreText').value = draft.readMoreText;
            if (draft.instagramLink !== undefined) document.getElementById('instagramLink').value = draft.instagramLink;
            if (draft.videoUrl !== undefined && document.getElementById('videoUrl')) document.getElementById('videoUrl').value = draft.videoUrl;
            if (draft.altText !== undefined) document.getElementById('altText').value = draft.altText;
            if (document.getElementById('publishAt') && draft.publishAt) document.getElementById('publishAt').value = draft.publishAt;

            this.currentGallery = Array.isArray(draft.gallery) ? [...draft.gallery] : [];
            const imgPreview = document.getElementById('image-preview');
            if (imgPreview && draft.imageUrl) {
                imgPreview.src = draft.imageUrl;
                imgPreview.classList.add('visible');
            }

            this.renderGalleryPreviews();
            this.updateLivePreview();
            const banner = document.getElementById('draft-autosave-banner');
            if (banner) banner.classList.add('hidden');
            this.showToast('💾 Rascunho restaurado com sucesso!', 'success', 2500);
        } catch (_) {
            this.showToast('Não foi possível restaurar o rascunho.', 'error');
        }
    },

    discardDraft() {
        this.clearSavedDraft();
        this.showToast('Rascunho descartado.', 'info', 2000);
    },

    clearSavedDraft() {
        try { localStorage.removeItem(this.DRAFT_KEY); } catch (_) {}
        const banner = document.getElementById('draft-autosave-banner');
        const statusEl = document.getElementById('draft-autosave-status');
        if (banner) banner.classList.add('hidden');
        if (statusEl) statusEl.classList.add('hidden');
    },

    closeNewsModal() {
        const modal = document.getElementById('news-modal');
        if (modal) modal.classList.remove('visible');
        this.resetForm();
    },

    resetForm() {
        const form = document.getElementById('news-form');
        if (form) form.reset();

        const idField = document.getElementById('news-id');
        if (idField) idField.value = '';
        const publishAtInput = document.getElementById('publishAt');
        if (publishAtInput) publishAtInput.value = '';

        const editModeField = document.getElementById('edit-mode');
        if (editModeField) editModeField.value = 'false';

        const btnSubmit = document.getElementById('btn-submit');
        if (btnSubmit) btnSubmit.textContent = 'Salvar Notícia';

        const imgPreview = document.getElementById('image-preview');
        if (imgPreview) imgPreview.classList.remove('visible');

        const publishedCheck = document.getElementById('published');
        if (publishedCheck) publishedCheck.checked = true;

        const carouselCheck = document.getElementById('inCarousel');
        if (carouselCheck) carouselCheck.checked = true;

        this.currentGallery = [];
        this.renderGalleryPreviews();
        this.updateLivePreview();
    },

    extractYouTubeId(url) {
        if (!url || typeof url !== 'string') return null;
        const match = url.trim().match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
        return match ? match[1] : null;
    },

    handleVideoUrlInput(val) {
        const ytId = this.extractYouTubeId(val);
        if (!ytId) return;
        const imgInput = document.getElementById('imageUrl');
        if (imgInput && !imgInput.value.trim()) {
            const thumb = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
            imgInput.value = thumb;
            const imgPreview = document.getElementById('image-preview');
            if (imgPreview) {
                imgPreview.src = thumb;
                imgPreview.classList.add('visible');
            }
            this.renderGalleryPreviews();
            this.updateLivePreview();
            this.showToast('🎬 Miniatura do vídeo do YouTube preenchida automaticamente como capa!', 'info', 2800);
        }
    },

    confirmClearForm() {
        if (confirm('Tem certeza que deseja limpar todos os campos deste formulário?')) {
            this.resetForm();
            this.showToast('Campos limpos!', 'info');
        }
    },

    async handleSubmit(event) {
        event.preventDefault();
        const btn = document.getElementById('btn-submit');
        btn.disabled = true;

        const token = localStorage.getItem('auth_token');
        const isEdit = document.getElementById('edit-mode').value === 'true';

        let linkVal = (document.getElementById('link')?.value || '').trim();
        if (!linkVal) linkVal = '#'; // Se não tiver link externo, assume '#' para abrir a galeria no portal

        let coverVal = (document.getElementById('imageUrl')?.value || '').trim();
        if (!coverVal && this.currentGallery && this.currentGallery.length > 0) {
            coverVal = this.currentGallery[0];
            document.getElementById('imageUrl').value = coverVal;
        }
        const videoVal = (document.getElementById('videoUrl')?.value || '').trim();
        if (!coverVal && videoVal) {
            const ytId = this.extractYouTubeId(videoVal);
            if (ytId) {
                coverVal = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
                document.getElementById('imageUrl').value = coverVal;
            }
        }

        const article = {
            id: document.getElementById('news-id').value,
            title: document.getElementById('title').value.trim(),
            link: linkVal,
            imageUrl: coverVal,
            category: document.getElementById('category').value,
            featured: document.getElementById('featured').checked,
            inCarousel: document.getElementById('inCarousel') ? document.getElementById('inCarousel').checked : true,
            published: document.getElementById('published').checked,
            date: document.getElementById('date').value,
            displayDate: document.getElementById('displayDate').value.trim(),
            description: document.getElementById('description').value.trim(),
            readMoreText: document.getElementById('readMoreText').value.trim() || 'Leia Mais',
            instagramLink: document.getElementById('instagramLink').value.trim(),
            videoUrl: videoVal,
            altText: document.getElementById('altText').value.trim(),
            gallery: this.currentGallery || [],
            publishAt: document.getElementById('publishAt')?.value ? new Date(document.getElementById('publishAt').value).toISOString() : null,
            views: isEdit ? (this.allNews.find(n => n.id === document.getElementById('news-id').value)?.views || 0) : 0
        };

        if (article.link !== '#' && !this.isValidURL(article.link)) {
            this.showToast('O link da matéria deve ser uma URL válida (http:// ou https://) ou ser deixado em branco.', 'error');
            btn.disabled = false;
            return;
        }

        if (!article.imageUrl) {
            this.showToast('Por favor, adicione ao menos uma foto (capa) para a notícia.', 'error');
            btn.disabled = false;
            return;
        }

        if (!this.isValidURL(article.imageUrl)) {
            this.showToast('A URL da imagem é inválida.', 'error');
            btn.disabled = false;
            return;
        }

        if (article.instagramLink && !this.isValidURL(article.instagramLink)) {
            this.showToast('O link do Instagram é inválido.', 'error');
            btn.disabled = false;
            return;
        }

        try {
            const response = await fetch(this.API_URL, {
                method: isEdit ? 'PUT' : 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(article)
            });

            if (response.ok) {
                if (!isEdit) this.clearSavedDraft();
                this.showToast(isEdit ? 'Notícia atualizada com sucesso!' : 'Notícia adicionada com sucesso!', 'success');
                this.closeNewsModal();
                await this.loadNews();
            } else {
                let errorMsg = 'Erro ao salvar a notícia no servidor.';
                try {
                    const data = await response.json();
                    if (data && data.message) errorMsg = data.message;
                } catch (_) {
                    errorMsg = `Erro ${response.status}: ${response.statusText || 'Falha ao processar.'}`;
                }

                if (response.status === 401 || response.status === 403) {
                    errorMsg = 'Sua sessão expirou ou você não está autenticado. Faça login novamente.';
                    localStorage.removeItem('auth_token');
                    setTimeout(() => location.reload(), 2500);
                }

                this.showToast(errorMsg, 'error');
            }
        } catch (e) {
            console.error('Erro ao salvar notícia:', e);
            this.showToast('Erro de conexão: certifique-se de que o backend está ativo na porta 3001.', 'error', 5000);
        } finally {
            btn.disabled = false;
        }
    },

    /* ================= Exclusão ================= */
    showDeleteConfirmation(id) {
        const article = this.allNews.find(n => n.id === id);
        if (!article) return;

        const modal = document.getElementById('delete-confirmation-modal');
        const newsTitleSpan = document.getElementById('news-title-to-delete');
        if (newsTitleSpan) newsTitleSpan.textContent = article.title;
        if (modal) modal.classList.add('visible');

        const confirmBtn = document.getElementById('confirm-delete-btn');
        const cancelBtn = document.getElementById('cancel-delete-btn');

        confirmBtn.onclick = async () => {
            confirmBtn.disabled = true;
            await this.confirmDelete(id);
            confirmBtn.disabled = false;
            this.hideDeleteConfirmation();
        };

        cancelBtn.onclick = () => this.hideDeleteConfirmation();
    },

    hideDeleteConfirmation() {
        const modal = document.getElementById('delete-confirmation-modal');
        if (modal) modal.classList.remove('visible');
    },

    async confirmDelete(id) {
        const token = localStorage.getItem('auth_token');

        try {
            const response = await fetch(this.API_URL, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ id })
            });

            if (response.ok) {
                this.showToast('Notícia excluída com sucesso!', 'success');
                await this.loadNews();
            } else {
                const data = await response.json();
                this.showToast(data.message || 'Erro ao excluir notícia.', 'error');
            }
        } catch (e) {
            console.error(e);
            this.showToast('Erro ao comunicar com o servidor.', 'error');
        }
    },

    /* ================= Upload Físico de Imagens com Compressão ================= */
    setupDragAndDrop() {
        const dropZone = document.getElementById('image-drop-zone');
        const fileInput = document.getElementById('image-file-input');
        if (!dropZone) return;

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
        });

        dropZone.addEventListener('dragover', () => dropZone.classList.add('drag-over'));
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));

        if (fileInput) {
            dropZone.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', async (e) => {
                if (e.target.files && e.target.files.length) {
                    await this.handleMultipleImageFiles(e.target.files);
                    fileInput.value = '';
                }
            });
        }

        dropZone.addEventListener('drop', async (e) => {
            dropZone.classList.remove('drag-over');
            const files = e.dataTransfer.files;
            if (files && files.length > 0) {
                await this.handleMultipleImageFiles(files);
            }
        });
    },

    async uploadSingleImage(file) {
        const originalKB = Math.max(1, Math.round((file.size || 0) / 1024));
        const compressedBase64 = await this.compressImage(file, 1200, 900, 0.82);
        const compressedKB = Math.max(1, Math.round((compressedBase64.length * 0.75) / 1024));
        const savedPct = originalKB > compressedKB ? Math.round((1 - compressedKB / originalKB) * 100) : 0;

        if (savedPct >= 15) {
            const origLabel = originalKB >= 1024 ? `${(originalKB / 1024).toFixed(1)} MB` : `${originalKB} KB`;
            this.showToast(`📸 Foto otimizada: ${origLabel} → ${compressedKB} KB (-${savedPct}%)`, 'info', 2600);
        }

        const token = localStorage.getItem('auth_token');
        try {
            const uploadRes = await fetch(this.UPLOAD_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ image: compressedBase64 })
            });

            if (uploadRes.ok) {
                const data = await uploadRes.json();
                return data.url;
            }
        } catch (_) {}
        return compressedBase64;
    },

    async handleMultipleImageFiles(fileList) {
        const files = Array.from(fileList || []).filter(f => f.type && f.type.startsWith('image/'));
        if (!files.length) {
            this.showToast('Por favor, envie apenas arquivos de imagem.', 'error');
            return;
        }

        const imageUrlInput = document.getElementById('imageUrl');
        this.showToast(`Otimizando e enviando ${files.length} ${files.length === 1 ? 'foto' : 'fotos'}...`, 'info', 2000);

        let added = 0;
        for (const file of files) {
            try {
                const url = await this.uploadSingleImage(file);
                if (!imageUrlInput.value.trim()) {
                    imageUrlInput.value = url;
                } else {
                    this.currentGallery.push(url);
                }
                added++;
            } catch (err) {
                console.error('Erro no upload de foto:', err);
            }
        }

        this.renderGalleryPreviews();
        this.updateLivePreview();
        this.showToast(`✅ ${added} ${added === 1 ? 'foto adicionada' : 'fotos adicionadas'} com sucesso!`, 'success', 2500);
    },

    async handleImageFile(file, targetInput) {
        try {
            const url = await this.uploadSingleImage(file);
            if (targetInput) {
                targetInput.value = url;
                targetInput.dispatchEvent(new Event('input'));
            }
            this.renderGalleryPreviews();
            this.updateLivePreview();
            this.showToast('Imagem processada com sucesso!', 'success', 2000);
        } catch (err) {
            console.error('Erro no processamento da imagem:', err);
            this.showToast('Não foi possível processar a imagem.', 'error');
        }
    },

    compressImage(file, maxWidth = 1200, maxHeight = 900, quality = 0.82) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let width = img.width;
                    let height = img.height;

                    if (width > maxWidth) {
                        height = Math.round((height * maxWidth) / width);
                        width = maxWidth;
                    }
                    if (height > maxHeight) {
                        width = Math.round((width * maxHeight) / height);
                        height = maxHeight;
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);

                    const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                    resolve(compressedDataUrl);
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    },

    /* ================= Gerenciador de Usuários ================= */
    async openUsersModal() {
        const modal = document.getElementById('users-modal');
        if (modal) modal.classList.add('visible');
        await this.loadUsers();
    },

    closeUsersModal() {
        const modal = document.getElementById('users-modal');
        if (modal) modal.classList.remove('visible');
        const form = document.getElementById('new-user-form');
        if (form) form.reset();
    },

    async loadUsers() {
        const container = document.getElementById('users-list-container');
        if (!container) return;
        container.innerHTML = '<p style="font-size: 0.85rem; color: var(--light-text-color);">Carregando usuários...</p>';

        const token = localStorage.getItem('auth_token');
        try {
            const res = await fetch(this.USERS_URL, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                const users = await res.json();
                const currentUsername = localStorage.getItem('auth_username') || 'admin';

                if (users.length === 0) {
                    container.innerHTML = '<p>Nenhum usuário cadastrado.</p>';
                    return;
                }

                container.innerHTML = users.map(u => {
                    const isSelf = u.username === currentUsername;
                    const deleteBtn = isSelf 
                        ? '<span style="font-size: 0.75rem; color: var(--light-text-color); font-weight: bold;">(Você)</span>'
                        : `<button class="btn-item-action delete" style="padding: 4px 8px; font-size: 0.78rem;" onclick="Admin.deleteUser('${u.id}', '${u.username}')">Excluir</button>`;

                    return `
                        <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border-bottom: 1px solid var(--border-color);">
                            <span style="font-weight: 600; font-size: 0.9rem;">👤 ${u.username}</span>
                            <div>${deleteBtn}</div>
                        </div>
                    `;
                }).join('');
            } else {
                container.innerHTML = '<p style="color: #e74c3c;">Erro ao carregar lista de usuários.</p>';
            }
        } catch (_) {
            container.innerHTML = '<p style="color: #e74c3c;">Falha na conexão com o servidor.</p>';
        }
    },

    async handleCreateUser(e) {
        e.preventDefault();
        const username = document.getElementById('new-username').value.trim();
        const password = document.getElementById('new-password-user').value;
        const btn = document.getElementById('btn-create-user');

        if (!username || !password || password.length < 6) {
            this.showToast('Informe usuário e senha com no mínimo 6 caracteres.', 'error');
            return;
        }

        btn.disabled = true;
        const token = localStorage.getItem('auth_token');

        try {
            const res = await fetch(this.USERS_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ username, password })
            });

            const data = await res.json();
            if (res.ok) {
                this.showToast(`Usuário "${username}" criado com sucesso!`, 'success');
                document.getElementById('new-user-form').reset();
                await this.loadUsers();
            } else {
                this.showToast(data.message || 'Erro ao criar usuário.', 'error');
            }
        } catch (_) {
            this.showToast('Erro de conexão com o servidor.', 'error');
        } finally {
            btn.disabled = false;
        }
    },

    async deleteUser(id, username) {
        if (!confirm(`Tem certeza que deseja excluir o usuário "${username}"?`)) return;

        const token = localStorage.getItem('auth_token');
        try {
            const res = await fetch(this.USERS_URL, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ id })
            });

            const data = await res.json();
            if (res.ok) {
                this.showToast(`Usuário "${username}" excluído!`, 'success');
                await this.loadUsers();
            } else {
                this.showToast(data.message || 'Erro ao excluir usuário.', 'error');
            }
        } catch (_) {
            this.showToast('Erro de conexão ao excluir usuário.', 'error');
        }
    },

    /* ================= Senha ================= */
    togglePasswordSection(show) {
        const section = document.getElementById('password-section');
        if (!section) return;
        section.classList.toggle('hidden', !show);
        if (!show) {
            const form = document.getElementById('password-form');
            if (form) form.reset();
            this.resetStrengthMeter();
        } else {
            section.scrollIntoView({ behavior: 'smooth' });
        }
    },

    setupPasswordStrength() {
        const passwordInput = document.getElementById('new-password');
        const strengthBar = document.getElementById('strength-bar');
        const strengthText = document.getElementById('strength-text');

        if (!passwordInput || !strengthBar || !strengthText) return;

        passwordInput.addEventListener('input', () => {
            const val = passwordInput.value;
            let strength = 0;

            if (val.length >= 6) strength++;
            if (val.length >= 10) strength++;
            if (/[A-Z]/.test(val)) strength++;
            if (/[0-9]/.test(val)) strength++;
            if (/[^A-Za-z0-9]/.test(val)) strength++;

            const colors = ['#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#1abc9c'];
            const labels = ['Fraca', 'Razoável', 'Boa', 'Forte', 'Muito Forte'];

            if (val.length === 0) {
                this.resetStrengthMeter();
            } else {
                strengthBar.style.width = (strength * 20) + '%';
                strengthBar.style.backgroundColor = colors[strength - 1] || colors[0];
                strengthText.textContent = `Força: ${labels[strength - 1] || labels[0]}`;
                strengthText.style.color = colors[strength - 1] || colors[0];
            }
        });
    },

    resetStrengthMeter() {
        const bar = document.getElementById('strength-bar');
        const text = document.getElementById('strength-text');
        if (bar) bar.style.width = '0';
        if (text) text.textContent = '';
    },

    async changePassword(event) {
        event.preventDefault();
        const currentPassword = document.getElementById('current-password').value;
        const newPassword = document.getElementById('new-password').value;
        const confirmPassword = document.getElementById('confirm-password').value;
        const token = localStorage.getItem('auth_token');

        if (newPassword.length < 6) {
            this.showToast('A nova senha deve ter pelo menos 6 caracteres.', 'error');
            return;
        }

        if (newPassword !== confirmPassword) {
            this.showToast('As senhas não coincidem.', 'error');
            return;
        }

        try {
            const response = await fetch(this.PASSWORD_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ currentPassword, newPassword })
            });

            const data = await response.json().catch(() => ({}));

            if (response.ok) {
                this.showToast('Senha alterada com sucesso!', 'success');
                this.togglePasswordSection(false);
            } else {
                this.showToast(data.message || `Erro ${response.status}: Falha ao alterar senha`, 'error');
            }
        } catch (error) {
            console.error('Erro ao alterar senha:', error);
            this.showToast('Falha na comunicação com o servidor', 'error');
        }
    },

    /* ================= CSV Import / Export ================= */
    exportNewsToCSV() {
        const newsToExport = this.filteredNews;
        if (newsToExport.length === 0) {
            this.showToast('Não há notícias para exportar.', 'info');
            return;
        }

        const headers = ['ID', 'Título', 'Categoria', 'Data', 'DataExibicao', 'Link', 'URL_Imagem', 'Descrição', 'Destaque', 'Publicado'];
        const csvRows = [headers.join(',')];

        newsToExport.forEach(item => {
            const values = [
                `"${(item.id || '').replace(/"/g, '""')}"`,
                `"${(item.title || '').replace(/"/g, '""')}"`,
                `"${(item.category || 'Educação Básica').replace(/"/g, '""')}"`,
                `"${(item.date || '').replace(/"/g, '""')}"`,
                `"${(item.displayDate || '').replace(/"/g, '""')}"`,
                `"${(item.link || '').replace(/"/g, '""')}"`,
                `"${(item.imageUrl || '').replace(/"/g, '""')}"`,
                `"${(item.description || '').replace(/"/g, '""')}"`,
                item.featured ? 'Sim' : 'Não',
                item.published !== false ? 'Sim' : 'Não'
            ];
            csvRows.push(values.join(','));
        });

        const csvString = '\uFEFF' + csvRows.join('\r\n');
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `noticias_exportadas_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
        this.showToast('Arquivo CSV baixado com sucesso!', 'success');
    },

    triggerCSVImport() {
        const input = document.getElementById('csv-import-input');
        if (input) input.click();
    },

    setupCSVImport() {
        const fileInput = document.getElementById('csv-import-input');
        if (!fileInput) return;

        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => this.processCSV(event.target.result);
            reader.readAsText(file, 'utf-8');
            fileInput.value = '';
        });
    },

    async processCSV(csvText) {
        const lines = csvText.split(/\r?\n/).filter(line => line.trim() !== '');
        if (lines.length < 2) {
            this.showToast('O arquivo CSV parece estar vazio ou sem linhas de dados.', 'error');
            return;
        }

        const token = localStorage.getItem('auth_token');
        let successCount = 0;

        for (let i = 1; i < lines.length; i++) {
            const columns = this.parseCSVRow(lines[i]);
            if (columns.length < 6) continue;

            const article = {
                title: columns[1] || 'Sem Título',
                category: columns[2] || 'Educação Básica',
                date: columns[3] || new Date().toISOString().slice(0, 10),
                displayDate: columns[4] || columns[3] || '',
                link: columns[5] || '',
                imageUrl: columns[6] || '',
                description: columns[7] || '',
                readMoreText: 'Leia Mais',
                published: true,
                featured: false
            };

            if (!this.isValidURL(article.link) || !this.isValidURL(article.imageUrl)) continue;

            try {
                const response = await fetch(this.API_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify(article)
                });
                if (response.ok) successCount++;
            } catch (e) {
                console.error(`Erro ao importar linha ${i}:`, e);
            }
        }

        this.showToast(`Importação finalizada! ${successCount} notícias importadas.`, 'success');
        await this.loadNews();
    },

    parseCSVRow(row) {
        const result = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < row.length; i++) {
            const char = row[i];
            if (char === '"' && row[i + 1] === '"') {
                current += '"';
                i++;
            } else if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                result.push(current);
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current);
        return result;
    },

    /* ================= Helpers de UI ================= */
    setupPasswordVisibilityToggles() {
        document.querySelectorAll('.toggle-password-visibility').forEach(toggle => {
            toggle.addEventListener('click', () => {
                const targetId = toggle.dataset.target;
                const passwordInput = document.getElementById(targetId);
                if (!passwordInput) return;
                if (passwordInput.type === 'password') {
                    passwordInput.type = 'text';
                    toggle.textContent = '🙈';
                } else {
                    passwordInput.type = 'password';
                    toggle.textContent = '👁️';
                }
            });
        });
    },

    setupImagePreview() {
        const imageUrlInput = document.getElementById('imageUrl');
        const imagePreview = document.getElementById('image-preview');

        if (!imageUrlInput) return;

        imageUrlInput.addEventListener('input', () => {
            const url = imageUrlInput.value.trim();
            if (imagePreview) {
                if (this.isValidURL(url)) {
                    imagePreview.src = url;
                    imagePreview.classList.add('visible');
                } else {
                    imagePreview.classList.remove('visible');
                }
            }
            this.renderGalleryPreviews();
            this.updateLivePreview();
        });

        if (imagePreview) {
            imagePreview.onerror = () => imagePreview.classList.remove('visible');
        }
    },

    setupLivePreview() {
        const inputs = ['title', 'imageUrl', 'displayDate', 'description', 'readMoreText', 'instagramLink', 'altText', 'category', 'featured'];
        inputs.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', () => this.updateLivePreview());
                el.addEventListener('change', () => this.updateLivePreview());
            }
        });
    },

    updateLivePreview() {
        const container = document.getElementById('live-preview-content');
        if (!container) return;

        const title = (document.getElementById('title')?.value || '').trim() || 'Título da Notícia';
        const imageUrl = (document.getElementById('imageUrl')?.value || '').trim() || 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=500&q=80';
        const displayDate = (document.getElementById('displayDate')?.value || '').trim() || 'Data de Exibição';
        const description = (document.getElementById('description')?.value || '').trim() || 'A prévia da descrição aparecerá aqui em tempo real...';
        const readMoreText = (document.getElementById('readMoreText')?.value || '').trim() || 'Leia Mais';
        const category = document.getElementById('category')?.value || 'Educação Básica';
        const isFeatured = document.getElementById('featured')?.checked;
        const instagramLink = (document.getElementById('instagramLink')?.value || '').trim();
        const gallery = this.currentGallery || [];

        const instaBadge = instagramLink ? `
            <span style="font-size: 0.75rem; background: rgba(225,48,108,0.1); color: #e1306c; padding: 2px 6px; border-radius: 4px; font-weight: 600;">
                📷 Instagram
            </span>
        ` : '';

        const starBadge = isFeatured ? `
            <span style="font-size: 0.75rem; background: #f1c40f; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 700;">
                ⭐ Destaque
            </span>
        ` : '';

        const galleryBadge = gallery.length > 0 ? `
            <span style="position: absolute; bottom: 8px; right: 8px; background: rgba(0,0,0,0.75); color: #fff; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px; font-weight: 600;">
                🖼️ +${gallery.length} fotos
            </span>
        ` : '';

        const galleryStrip = gallery.length > 0 ? `
            <div style="display: flex; gap: 4px; padding: 6px 12px; background: rgba(0,0,0,0.03); border-top: 1px solid var(--border-color); overflow-x: auto;">
                ${gallery.slice(0, 4).map(img => `
                    <img src="${img}" alt="Miniatura" style="width: 36px; height: 36px; border-radius: 4px; object-fit: cover; border: 1px solid var(--border-color); flex-shrink: 0;" onerror="this.src='https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=100&q=80'">
                `).join('')}
                ${gallery.length > 4 ? `
                    <span style="font-size: 0.72rem; align-self: center; color: var(--light-text-color); font-weight: 700; margin-left: 2px;">+${gallery.length - 4}</span>
                ` : ''}
            </div>
        ` : '';

        container.innerHTML = `
            <div class="news-card visible" style="opacity: 1; transform: none; margin: 0; box-shadow: 0 4px 14px rgba(0,0,0,0.08); border-radius: 14px;">
                <div class="card-img-container" style="position: relative; overflow: hidden; height: 200px;">
                    <img src="${imageUrl}" alt="Prévia" onerror="this.src='https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=500&q=80'" style="width: 100%; height: 200px; object-fit: cover; display: block;">
                    <span class="badge-category-overlay">📂 ${category}</span>
                    ${galleryBadge}
                </div>
                ${galleryStrip}
                <div class="news-content">
                    <div class="card-meta" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 4px;">
                        <span class="news-date">📅 ${displayDate}</span>
                        <div>
                            ${starBadge}
                            ${instaBadge}
                        </div>
                    </div>
                    <h3 class="news-title" style="font-size: 1.05rem; margin: 0 0 8px 0; line-height: 1.35;">${title}</h3>
                    <p class="news-description" style="font-size: 0.86rem; color: var(--light-text-color); margin-bottom: 12px; line-height: 1.45;">${description}</p>
                    <div class="card-actions-row" style="margin-top: auto; padding-top: 10px; border-top: 1px solid var(--border-color);">
                        <button type="button" class="btn-card-read" style="padding: 7px 12px; font-size: 0.82rem;">${readMoreText} →</button>
                    </div>
                </div>
            </div>
        `;
    },

    setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const usersModal = document.getElementById('users-modal');
                const newsModal = document.getElementById('news-modal');
                const deleteModal = document.getElementById('delete-confirmation-modal');

                if (usersModal && usersModal.classList.contains('visible')) {
                    this.closeUsersModal();
                } else if (deleteModal && deleteModal.classList.contains('visible')) {
                    this.hideDeleteConfirmation();
                } else if (newsModal && newsModal.classList.contains('visible')) {
                    this.closeNewsModal();
                }
            }
        });
    },

    showToast(message, type = 'info', duration = 3500) {
        const toastContainer = document.getElementById('toast-container');
        if (!toastContainer) return;

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;

        let icon = 'ℹ️';
        if (type === 'success') icon = '✅';
        else if (type === 'error') icon = '❌';

        toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-message">${message}</span>`;
        toastContainer.appendChild(toast);

        setTimeout(() => toast.remove(), duration);
    },

    isValidURL(string) {
        if (!string) return false;
        if (string.startsWith('/uploads/') || string.startsWith('uploads/')) return true;
        try {
            const url = new URL(string);
            return url.protocol === 'http:' || url.protocol === 'https:' || string.startsWith('data:image/');
        } catch (_) {
            return false;
        }
    }
};

document.addEventListener('DOMContentLoaded', () => Admin.init());
