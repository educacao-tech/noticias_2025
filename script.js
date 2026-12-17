const App = {
    async init() {
        this.theme.init();
        this.accessibility.init();
        this.pwa.init();
        this.lightbox.init();
        this.reader.init();
        await this.news.init();
        this.filter.init();
        this.ui.init();
    },

    /**
     * Módulo para gerenciar o tema (claro/escuro).
     */
    
    /**
     * Módulo de Acessibilidade Visual (Fontes e Alto Contraste).
     */
    accessibility: {
        currentSize: 16,
        init() {
            const savedSize = localStorage.getItem('user_font_size');
            if (savedSize) {
                this.currentSize = parseInt(savedSize, 10);
                document.documentElement.style.fontSize = this.currentSize + 'px';
            }
            const highContrast = localStorage.getItem('high_contrast') === 'true';
            if (highContrast) {
                document.body.classList.add('high-contrast');
            }
        },

        changeFontSize(delta) {
            this.currentSize = Math.min(24, Math.max(13, this.currentSize + delta * 2));
            document.documentElement.style.fontSize = this.currentSize + 'px';
            localStorage.setItem('user_font_size', this.currentSize);
        },

        resetFontSize() {
            this.currentSize = 16;
            document.documentElement.style.fontSize = '16px';
            localStorage.removeItem('user_font_size');
        },

        toggleContrast() {
            const isHc = document.body.classList.toggle('high-contrast');
            localStorage.setItem('high_contrast', isHc ? 'true' : 'false');
        }
    },

    /**
     * Módulo PWA (Progressive Web App - Instalação no Celular e Cache Offline).
     */
    pwa: {
        deferredPrompt: null,
        init() {
            if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                    navigator.serviceWorker.register('./sw.js').catch(() => {});
                });
            }

            const installBtn = document.getElementById('btn-install-pwa');
            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                this.deferredPrompt = e;
                if (installBtn) installBtn.classList.remove('hidden');
            });

            if (installBtn) {
                installBtn.addEventListener('click', async () => {
                    if (this.deferredPrompt) {
                        this.deferredPrompt.prompt();
                        const { outcome } = await this.deferredPrompt.userChoice;
                        if (outcome === 'accepted') {
                            installBtn.classList.add('hidden');
                        }
                        this.deferredPrompt = null;
                    }
                });
            }
        }
    },

    /**
     * Módulo de Reações com Emojis (❤️, 👏, 💡, 🎉)
     */
    reactions: {
        async react(articleId, reactionType, btnElement) {
            const storageKey = `reacted_${articleId}_${reactionType}`;
            if (localStorage.getItem(storageKey)) {
                App.share.showToast('Você já enviou esta reação para esta matéria!', 'info');
                return;
            }

            btnElement.classList.add('react-popped');
            setTimeout(() => btnElement.classList.remove('react-popped'), 400);

            const countSpan = btnElement.querySelector('.reaction-count');
            if (countSpan) {
                const cur = parseInt(countSpan.textContent, 10) || 0;
                countSpan.textContent = cur + 1;
            }
            btnElement.classList.add('user-reacted');
            localStorage.setItem(storageKey, 'true');

            const API_BASE = (window.location.protocol === 'http:' || window.location.protocol === 'https:') ? '' : 'http://localhost:3001';
            try {
                await fetch(`${API_BASE}/api/news/react`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: articleId, reaction: reactionType })
                });
            } catch (_) {}
        }
    },

    theme: {
        icons: {
            sun: '<path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 12c0 .55.45 1 1 1h2c.55 0 1-.45 1-1s-.45-1-1-1H3c-.55 0-1 .45-1 1zm18 0c0 .55.45 1 1 1h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1zm-8-8c.55 0 1-.45 1-1V1c0-.55-.45-1-1-1s-1 .45-1 1v2c0 .55.45 1 1 1zm0 16c.55 0 1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1v2c0 .55.45 1 1 1zM5.64 5.64c.39.39 1.02.39 1.41 0 .39-.39.39-1.02 0-1.41L5.64 2.81c-.39-.39-1.02-.39-1.41 0-.39.39-.39 1.02 0 1.41l1.41 1.42zM18.36 18.36c.39.39 1.02.39 1.41 0 .39-.39.39-1.02 0-1.41l-1.41-1.41c-.39-.39-1.02-.39-1.41 0-.39.39-.39 1.02 0 1.41l1.41 1.41zM5.64 18.36c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0l1.41-1.41c.39-.39.39-1.02 0-1.41-.39-.39-1.02-.39-1.41 0l-1.41 1.41zM18.36 5.64c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0l1.41-1.41c.39-.39.39-1.02 0-1.41-.39-.39-1.02-.39-1.41 0l-1.41 1.41z" />',
            moon: '<path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.64-.11 2.41-.31-1.12-.9-1.91-2.18-1.91-3.69 0-2.48 2.02-4.5 4.5-4.5.31 0 .62.03.91.09C19.53 6.88 16.03 3 12 3z" />'
        },

        init() {
            this.themeToggle = document.getElementById('theme-toggle');
            this.themeIcon = document.getElementById('theme-icon');
            this.themeStatus = document.getElementById('theme-status');
            this.htmlEl = document.documentElement;
            this.setInitialTheme();
            this.addLoginButtonListener();
            this.addEventListeners();
        },

        setInitialTheme() {
            const savedTheme = localStorage.getItem('theme');
            const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            const initialTheme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
            this.update(initialTheme);
        },

        addEventListeners() {
            if (!this.themeToggle) return;
            this.themeToggle.addEventListener('click', () => {
                this.themeToggle.classList.add('rotating');
                const currentTheme = this.htmlEl.getAttribute('data-theme');
                const newTheme = currentTheme === 'light' ? 'dark' : 'light';
                this.update(newTheme);
            });

            this.themeToggle.addEventListener('animationend', () => {
                this.themeToggle.classList.remove('rotating');
            }, { once: true });
        },

        addLoginButtonListener() {
            const loginButton = document.getElementById('login-button');
            if (loginButton) {
                loginButton.addEventListener('click', () => window.location.href = 'admin.html');
            }
        },

        update(theme) {
            this.htmlEl.setAttribute('data-theme', theme);
            localStorage.setItem('theme', theme);

            const isDark = theme === 'dark';
            if (this.themeIcon) {
                this.themeIcon.innerHTML = isDark ? this.icons.sun : this.icons.moon;
            }

            if (this.themeStatus) {
                this.themeStatus.textContent = `Tema alterado para ${isDark ? 'escuro' : 'claro'}.`;
            }
        }
    },

    /**
     * Módulo de Registro de Visualizações (Métricas de Engajamento).
     */
    views: {
        async record(id) {
            if (!id) return;
            try {
                await fetch('/api/news/view', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
            } catch (_) {
                // Silencioso se falhar no backend
            }
        }
    },

    /**
     * Módulo Lightbox - Visualizador de Fotos em Alta Resolução com Galeria.
     */
    lightbox: {
        images: [],
        currentIndex: 0,
        captionText: '',

        init() {
            this.modal = document.getElementById('lightbox-modal');
            this.mainImg = document.getElementById('lightbox-main-img');
            this.caption = document.getElementById('lightbox-caption');
            this.counter = document.getElementById('lightbox-counter');
            this.downloadBtn = document.getElementById('lightbox-download-btn');
            this.prevBtn = document.getElementById('lightbox-prev-btn');
            this.nextBtn = document.getElementById('lightbox-next-btn');
            this.thumbsContainer = document.getElementById('lightbox-thumbnails');

            if (!this.modal) return;

            // Fechar ao clicar fora da imagem
            this.modal.addEventListener('click', (e) => {
                if (e.target === this.modal || e.target.classList.contains('lightbox-content-wrapper') || e.target.classList.contains('lightbox-image-box')) {
                    this.close();
                }
            });

            // Navegação por Teclado
            document.addEventListener('keydown', (e) => {
                if (!this.modal.classList.contains('active')) return;
                if (e.key === 'Escape') this.close();
                if (e.key === 'ArrowLeft') this.prev();
                if (e.key === 'ArrowRight') this.next();
            });

            // Navegação por Toque (Swipe) em Celulares e Tablets
            let touchStartX = 0;
            let touchEndX = 0;
            this.modal.addEventListener('touchstart', (e) => {
                touchStartX = e.changedTouches[0].screenX;
            }, { passive: true });

            this.modal.addEventListener('touchend', (e) => {
                touchEndX = e.changedTouches[0].screenX;
                const diff = touchEndX - touchStartX;
                if (Math.abs(diff) > 45) {
                    if (diff < 0) this.next();
                    else this.prev();
                }
            }, { passive: true });
        },

        open(images, startIndex = 0, caption = '') {
            if (!images || images.length === 0) return;
            this.images = Array.isArray(images) ? images : [images];
            this.currentIndex = startIndex >= 0 && startIndex < this.images.length ? startIndex : 0;
            this.captionText = caption;

            this.updateImage();
            this.modal.classList.add('active');
            document.body.classList.add('lightbox-is-open');
            document.body.style.overflow = 'hidden'; // Evita scroll do fundo
            document.querySelectorAll('[vw], [vw-access-button], [vw-plugin-wrapper]').forEach(el => {
                el.style.setProperty('display', 'none', 'important');
                el.style.setProperty('visibility', 'hidden', 'important');
            });
        },

        close() {
            if (!this.modal) return;
            this.modal.classList.remove('active');
            document.body.classList.remove('lightbox-is-open');
            if (this.mainImg) this.mainImg.classList.remove('zoomed');
            document.body.style.overflow = '';
            document.querySelectorAll('[vw], [vw-access-button], [vw-plugin-wrapper]').forEach(el => {
                el.style.removeProperty('display');
                el.style.removeProperty('visibility');
            });
        },

        goTo(index) {
            if (index >= 0 && index < this.images.length) {
                this.currentIndex = index;
                this.updateImage();
            }
        },

        updateImage() {
            const currentUrl = this.images[this.currentIndex];
            this.mainImg.src = currentUrl;
            this.mainImg.classList.remove('zoomed');

            if (this.caption) this.caption.textContent = this.captionText;
            if (this.counter) this.counter.textContent = `${this.currentIndex + 1} de ${this.images.length}`;
            if (this.downloadBtn) this.downloadBtn.href = currentUrl;

            // Controle das setas
            const hasMultiple = this.images.length > 1;
            if (this.prevBtn) {
                this.prevBtn.style.display = hasMultiple ? 'inline-flex' : 'none';
                this.prevBtn.disabled = this.currentIndex === 0;
            }
            if (this.nextBtn) {
                this.nextBtn.style.display = hasMultiple ? 'inline-flex' : 'none';
                this.nextBtn.disabled = this.currentIndex === this.images.length - 1;
            }

            // Barra inferior de miniaturas da galeria
            if (this.thumbsContainer) {
                if (hasMultiple) {
                    this.thumbsContainer.style.display = 'flex';
                    this.thumbsContainer.innerHTML = this.images.map((img, i) => `
                        <img src="${img}" class="lightbox-thumb ${i === this.currentIndex ? 'active' : ''}" 
                             alt="Foto ${i + 1}" 
                             onclick="App.lightbox.goTo(${i})"
                             title="Ir para foto ${i + 1}">
                    `).join('');
                } else {
                    this.thumbsContainer.style.display = 'none';
                    this.thumbsContainer.innerHTML = '';
                }
            }
        },

        next() {
            if (this.currentIndex < this.images.length - 1) {
                this.currentIndex++;
                this.updateImage();
            }
        },

        prev() {
            if (this.currentIndex > 0) {
                this.currentIndex--;
                this.updateImage();
            }
        },

        toggleZoom() {
            if (this.mainImg) {
                this.mainImg.classList.toggle('zoomed');
            }
        }
    },

    /**
     * Módulo Leitor de Notícia Completa (Modo Imersivo).
     */
    reader: {
        modal: null,
        currentArticle: null,

        init() {
            this.modal = document.getElementById('reader-modal');
            if (!this.modal) return;

            this.modal.addEventListener('click', (e) => {
                if (e.target === this.modal) this.close();
            });

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && this.modal.classList.contains('active')) {
                    this.close();
                }
            });

            // Atualiza barra de progresso de leitura conforme o usuário rola o modal
            this.modal.addEventListener('scroll', () => this.updateReadingProgress());
        },

        updateReadingProgress() {
            const bar = document.getElementById('reader-progress-bar');
            if (!bar || !this.modal) return;
            const scrollable = this.modal.scrollHeight - this.modal.clientHeight;
            const pct = scrollable > 0 ? Math.min(100, Math.round((this.modal.scrollTop / scrollable) * 100)) : 0;
            bar.style.width = `${pct}%`;
        },

        printArticle() {
            window.print();
        },

        open(articleId) {
            const article = App.news.allNews.find(n => n.id === articleId);
            if (!article) return;
            this.currentArticle = article;
            App.views.record(article.id);

            const catEl = document.getElementById('reader-category');
            if (catEl) catEl.textContent = '📂 ' + (article.category || 'Geral');

            // Selo automático ✨ NOVA no leitor se publicada nos últimos 7 dias
            const metaBar = document.querySelector('.reader-meta-bar');
            if (metaBar) {
                const existingNewBadge = metaBar.querySelector('.badge-new-news');
                if (existingNewBadge) existingNewBadge.remove();
                if (App.news.isRecentNews(article.date)) {
                    const newSpan = document.createElement('span');
                    newSpan.className = 'badge-new-news';
                    newSpan.title = 'Publicada nos últimos 7 dias';
                    newSpan.textContent = '✨ NOVA';
                    metaBar.prepend(newSpan);
                }
            }

            const dateEl = document.getElementById('reader-date');
            if (dateEl) dateEl.textContent = '📅 ' + (article.displayDate || article.date);

            const viewsEl = document.getElementById('reader-views');
            if (viewsEl) viewsEl.textContent = `👁️ ${(article.views || 0)} acessos`;

            const timeEl = document.getElementById('reader-reading-time');
            if (timeEl) timeEl.textContent = '⏱️ ' + App.news.calcReadingTime(article.description);

            const titleEl = document.getElementById('reader-title');
            if (titleEl) titleEl.textContent = article.title;

            // Galeria e imagens
            const allImages = [article.imageUrl, ...(article.gallery || [])]
                .filter(Boolean)
                .map(url => App.news.resolveImageUrl(url));
            const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=1000&q=80';
            const mainImgEl = document.getElementById('reader-main-img');
            if (mainImgEl) {
                mainImgEl.src = allImages[0] || fallbackImg;
                mainImgEl.alt = article.altText || article.title;
                mainImgEl.onerror = () => { mainImgEl.src = fallbackImg; };
            }

            const stripEl = document.getElementById('reader-gallery-strip');
            if (stripEl) {
                if (allImages.length > 1) {
                    stripEl.style.display = 'flex';
                    stripEl.innerHTML = allImages.map((img, idx) => `
                        <button type="button" class="reader-thumb-btn ${idx === 0 ? 'active' : ''}" 
                                onclick="App.reader.switchImage('${img}', this, ${idx})" 
                                title="Ver foto ${idx + 1}">
                            <img src="${img}" alt="Miniatura ${idx + 1}" onerror="this.src='${fallbackImg}'">
                        </button>
                    `).join('');
                } else {
                    stripEl.style.display = 'none';
                    stripEl.innerHTML = '';
                }
            }

            // Player de Vídeo do YouTube (se a notícia tiver videoUrl)
            const videoBox = document.getElementById('reader-video-container');
            if (videoBox) {
                const embedUrl = App.news.getYouTubeEmbedUrl(article.videoUrl);
                if (embedUrl) {
                    videoBox.innerHTML = `
                        <div class="reader-video-header">🎬 Assista ao vídeo da matéria</div>
                        <div class="reader-video-frame-wrapper">
                            <iframe src="${embedUrl}"
                                    title="Vídeo: ${(article.title || '').replace(/"/g, '&quot;')}"
                                    frameborder="0"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    allowfullscreen></iframe>
                        </div>
                    `;
                    videoBox.classList.remove('hidden');
                } else {
                    videoBox.innerHTML = '';
                    videoBox.classList.add('hidden');
                }
            }

            // Botão oficial externo
            const extBtn = document.getElementById('reader-external-btn');
            if (extBtn) {
                if (article.link && article.link !== '#' && article.link.trim() !== '') {
                    extBtn.href = article.link;
                    extBtn.classList.remove('hidden');
                } else {
                    extBtn.classList.add('hidden');
                }
            }

            // WhatsApp Share (usa link direto ?noticia=ID para cair direto na matéria)
            const directUrl = this.getDirectLink(article.id);
            const waBtn = document.getElementById('reader-whatsapp-btn');
            if (waBtn) {
                const shareText = encodeURIComponent(`${article.title} - ${directUrl}`);
                waBtn.href = `https://api.whatsapp.com/send?text=${shareText}`;
            }

            // Atualiza a URL do navegador com ?noticia=ID sem recarregar
            try {
                if (window.location.protocol.startsWith('http')) {
                    const url = new URL(window.location.href);
                    url.searchParams.set('noticia', article.id);
                    window.history.replaceState(null, '', url.toString());
                }
            } catch (_) {}

            // Corpo da notícia formatado
            const bodyEl = document.getElementById('reader-body');
            if (bodyEl) {
                bodyEl.innerHTML = App.news.formatDescription(article.description);
            }

            // Reações
            this.renderReactions(article);

            // #4 Notícias Relacionadas (mesma categoria)
            this.renderRelated(article);

            if (this.modal) {
                this.modal.classList.add('active');
                this.modal.scrollTop = 0;
                const card = this.modal.querySelector('.reader-modal-card');
                if (card) card.scrollTop = 0;
                this.updateReadingProgress();
            }
            document.body.style.overflow = 'hidden';
        },

        renderRelated(article) {
            const section = document.getElementById('reader-related-section');
            const grid = document.getElementById('reader-related-grid');
            if (!section || !grid) return;

            const currentCat = (article.category || 'Educação Básica').toLowerCase();
            const others = (App.news.allNews || []).filter(n => n.id !== article.id);
            const sameCat = others.filter(n => (n.category || 'Educação Básica').toLowerCase() === currentCat);
            const fallbackOthers = others.filter(n => (n.category || 'Educação Básica').toLowerCase() !== currentCat);
            const related = [...sameCat, ...fallbackOthers].slice(0, 3);

            if (related.length === 0) {
                section.classList.add('hidden');
                grid.innerHTML = '';
                return;
            }

            const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=500&q=80';
            grid.innerHTML = related.map(item => {
                const img = App.news.resolveImageUrl(item.imageUrl) || fallbackImg;
                const catName = item.category || 'Educação Básica';
                const catClass = App.news.getCategoryClass(catName);
                const shortDate = App.news.formatShortDate(item.date, item.displayDate);
                return `
                    <article class="reader-related-card" onclick="App.reader.open('${item.id}')" title="Ler: ${(item.title || '').replace(/"/g, '&quot;')}">
                        <div class="reader-related-thumb">
                            <img src="${img}" alt="${(item.altText || item.title || '').replace(/"/g, '&quot;')}" loading="lazy" onerror="this.onerror=null; this.src='${fallbackImg}'">
                        </div>
                        <div class="reader-related-body">
                            <div class="reader-related-meta">
                                <span class="card-category-pill ${catClass}">${catName}</span>
                                <span class="reader-related-date">${shortDate}</span>
                            </div>
                            <h4 class="reader-related-card-title">${item.title}</h4>
                        </div>
                    </article>
                `;
            }).join('');

            section.classList.remove('hidden');
        },

        getDirectLink(articleId) {
            if (window.location.protocol.startsWith('http')) {
                const base = `${window.location.origin}${window.location.pathname}`;
                return `${base}?noticia=${encodeURIComponent(articleId)}`;
            }
            return window.location.href;
        },

        switchImage(url, btnEl, index) {
            const mainImg = document.getElementById('reader-main-img');
            if (mainImg) mainImg.src = url;
            document.querySelectorAll('.reader-thumb-btn').forEach(b => b.classList.remove('active'));
            if (btnEl) btnEl.classList.add('active');
        },

        zoomMainImage() {
            if (!this.currentArticle) return;
            const allImages = [this.currentArticle.imageUrl, ...(this.currentArticle.gallery || [])].filter(Boolean);
            const mainImg = document.getElementById('reader-main-img');
            const currentSrc = mainImg?.src || allImages[0];
            let foundIdx = allImages.findIndex(img => currentSrc.includes(img) || img.includes(currentSrc));
            if (foundIdx === -1) foundIdx = 0;
            App.lightbox.open(allImages, foundIdx, this.currentArticle.title);
        },

        renderReactions(article) {
            const container = document.getElementById('reader-reactions-container');
            if (!container) return;
            const reactions = article.reactions || { love: 0, clap: 0, idea: 0, party: 0 };
            container.innerHTML = `
                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'love', this)">
                    <span class="emoji-icon">❤️</span> Adorei <span class="reaction-count">${reactions.love || 0}</span>
                </button>
                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'clap', this)">
                    <span class="emoji-icon">👏</span> Parabéns <span class="reaction-count">${reactions.clap || 0}</span>
                </button>
                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'idea', this)">
                    <span class="emoji-icon">💡</span> Inspirador <span class="reaction-count">${reactions.idea || 0}</span>
                </button>
                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'party', this)">
                    <span class="emoji-icon">🎉</span> Comemorar <span class="reaction-count">${reactions.party || 0}</span>
                </button>
            `;
        },

        toggleSpeech() {
            if (!this.currentArticle) return;
            const text = `${this.currentArticle.title}. ${this.currentArticle.description}`;
            App.speech.speak(encodeURIComponent(text));
        },

        copyCurrentLink() {
            if (!this.currentArticle) return;
            const url = this.getDirectLink(this.currentArticle.id);
            App.share.copy(url);
        },

        close() {
            if (!this.modal) return;
            this.modal.classList.remove('active');
            document.body.style.overflow = '';
            // Para o vídeo do YouTube imediatamente ao fechar o leitor
            const videoBox = document.getElementById('reader-video-container');
            if (videoBox) {
                videoBox.innerHTML = '';
                videoBox.classList.add('hidden');
            }
            if (window.speechSynthesis && window.speechSynthesis.speaking) {
                window.speechSynthesis.cancel();
            }
            // Remove ?noticia=ID da URL ao fechar o leitor
            try {
                if (window.location.protocol.startsWith('http')) {
                    const url = new URL(window.location.href);
                    if (url.searchParams.has('noticia')) {
                        url.searchParams.delete('noticia');
                        window.history.replaceState(null, '', url.toString());
                    }
                }
            } catch (_) {}
        }
    },

    /**
     * Módulo do Carrossel Automático de Notícias em Destaque.
     * Seleciona automaticamente as notícias mais recentes (priorizando destaques)
     * e alterna os slides automaticamente com controles manuais e pausa inteligente.
     */
    carousel: {
        MAX_SLIDES: 5,
        INTERVAL_MS: 6000,
        items: [],
        currentIndex: 0,
        timerId: null,
        isPaused: false,
        isHovered: false,
        container: null,
        touchStartX: 0,

        selectItems(newsList) {
            if (!Array.isArray(newsList) || newsList.length === 0) return [];
            // Elegíveis: todas as notícias publicadas que não foram excluídas explicitamente do carrossel
            const eligible = newsList.filter(item => item.inCarousel !== false);
            if (eligible.length === 0) return [];

            // Prioridade 1: notícias fixadas como destaque (featured)
            const featured = eligible.filter(item => Boolean(item.featured));
            // Prioridade 2: últimas notícias recentes para preenchimento automático
            const recent = eligible.filter(item => !item.featured);

            return [...featured, ...recent].slice(0, this.MAX_SLIDES);
        },

        render(container, items) {
            this.stop();
            this.container = container;
            this.items = items || [];
            this.currentIndex = 0;

            if (!this.container || this.items.length === 0) {
                if (this.container) this.container.classList.add('hidden');
                return;
            }

            const hasMultiple = this.items.length > 1;
            const slidesHtml = this.items
                .map((article, idx) => App.news.buildHeroSlideHtml(article, idx, idx === 0))
                .join('');

            const fallbackThumb = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=300&q=70';

            const dotsHtml = hasMultiple ? this.items.map((article, idx) => {
                const safeTitle = (article.title || `Slide ${idx + 1}`).replace(/"/g, '&quot;');
                return `
                    <button type="button"
                            class="hero-carousel-dot ${idx === 0 ? 'active' : ''}"
                            onclick="App.carousel.goTo(${idx})"
                            aria-label="Ir para notícia ${idx + 1}: ${safeTitle}"
                            title="${safeTitle}">
                    </button>
                `;
            }).join('') : '';

            const miniTabsHtml = hasMultiple ? this.items.map((article, idx) => {
                const safeTitle = (article.title || `Notícia ${idx + 1}`).replace(/"/g, '&quot;');
                const thumbImg = App.news.resolveImageUrl(article.imageUrl) || fallbackThumb;
                return `
                    <button type="button"
                            class="hero-carousel-tab ${idx === 0 ? 'active' : ''}"
                            onclick="App.carousel.goTo(${idx})"
                            role="tab"
                            aria-selected="${idx === 0}"
                            title="${safeTitle}">
                        <img src="${thumbImg}" alt="" class="hero-carousel-tab-thumb" loading="lazy" onerror="this.onerror=null; this.src='${fallbackThumb}'">
                        <span class="hero-carousel-tab-text">${article.title || `Notícia ${idx + 1}`}</span>
                    </button>
                `;
            }).join('') : '';

            this.container.innerHTML = `
                <div class="hero-carousel" role="region" aria-roledescription="carrossel" aria-label="Carrossel automático de notícias em destaque">
                    ${hasMultiple ? `
                        <div class="hero-carousel-progress-bar" aria-hidden="true">
                            <div class="hero-carousel-progress-fill" id="hero-carousel-progress"></div>
                        </div>
                    ` : ''}

                    <div class="hero-carousel-viewport">
                        <div class="hero-carousel-track">
                            ${slidesHtml}
                        </div>

                        ${hasMultiple ? `
                            <button type="button" class="hero-carousel-nav prev" onclick="App.carousel.prev()" aria-label="Notícia anterior" title="Notícia anterior">
                                &#10094;
                            </button>
                            <button type="button" class="hero-carousel-nav next" onclick="App.carousel.next()" aria-label="Próxima notícia" title="Próxima notícia">
                                &#10095;
                            </button>
                        ` : ''}
                    </div>

                    ${hasMultiple ? `
                        <div class="hero-carousel-controls">
                            <div class="hero-carousel-tabs" role="tablist" aria-label="Manchetes em destaque">
                                ${miniTabsHtml}
                            </div>
                            <div class="hero-carousel-dots" role="tablist" aria-label="Selecionar notícia do carrossel">
                                ${dotsHtml}
                            </div>
                            <div class="hero-carousel-meta-controls">
                                <span id="hero-carousel-counter" class="hero-carousel-counter">1 / ${this.items.length}</span>
                                <button type="button" id="hero-carousel-pause-btn" class="hero-carousel-pause-btn" onclick="App.carousel.togglePause()" title="Pausar ou retomar rotação automática">
                                    ${this.isPaused ? '▶ Retomar' : '⏸ Pausar'}
                                </button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;

            this.container.classList.remove('hidden');

            if (hasMultiple) {
                const carouselEl = this.container.querySelector('.hero-carousel');
                if (carouselEl) {
                    carouselEl.addEventListener('mouseenter', () => {
                        this.isHovered = true;
                        this.pauseProgressVisual();
                    });
                    carouselEl.addEventListener('mouseleave', () => {
                        this.isHovered = false;
                        if (!this.isPaused) this.restartProgressVisual();
                    });
                    carouselEl.addEventListener('touchstart', (e) => {
                        this.touchStartX = e.changedTouches[0].screenX;
                    }, { passive: true });
                    carouselEl.addEventListener('touchend', (e) => {
                        const diff = e.changedTouches[0].screenX - this.touchStartX;
                        if (Math.abs(diff) > 50) {
                            if (diff < 0) this.next();
                            else this.prev();
                        }
                    }, { passive: true });
                }
                this.start();
            }
        },

        updateSlides() {
            if (!this.container) return;
            const slides = this.container.querySelectorAll('.hero-carousel-slide');
            slides.forEach((slide, idx) => {
                const isActive = idx === this.currentIndex;
                slide.classList.toggle('active', isActive);
                slide.setAttribute('aria-hidden', String(!isActive));
            });

            const dots = this.container.querySelectorAll('.hero-carousel-dot');
            dots.forEach((dot, idx) => {
                dot.classList.toggle('active', idx === this.currentIndex);
            });

            const tabs = this.container.querySelectorAll('.hero-carousel-tab');
            tabs.forEach((tab, idx) => {
                const isActive = idx === this.currentIndex;
                tab.classList.toggle('active', isActive);
                tab.setAttribute('aria-selected', String(isActive));
            });

            const counter = document.getElementById('hero-carousel-counter');
            if (counter) {
                counter.textContent = `${this.currentIndex + 1} / ${this.items.length}`;
            }

            this.restartProgressVisual();
        },

        goTo(index) {
            if (this.items.length <= 1) return;
            this.currentIndex = (index + this.items.length) % this.items.length;
            this.updateSlides();
            if (!this.isPaused) {
                this.resetTimer();
            }
        },

        next() {
            this.goTo(this.currentIndex + 1);
        },

        prev() {
            this.goTo(this.currentIndex - 1);
        },

        togglePause() {
            this.isPaused = !this.isPaused;
            const btn = document.getElementById('hero-carousel-pause-btn');
            if (btn) {
                btn.textContent = this.isPaused ? '▶ Retomar' : '⏸ Pausar';
            }
            if (this.isPaused) {
                this.stop();
                this.pauseProgressVisual();
            } else {
                this.start();
            }
        },

        start() {
            this.stop();
            if (this.items.length <= 1 || this.isPaused) return;
            this.restartProgressVisual();
            this.timerId = setInterval(() => {
                const readerOpen = document.getElementById('reader-modal')?.classList.contains('active');
                const lightboxOpen = document.getElementById('lightbox-modal')?.classList.contains('active');
                if (!this.isHovered && !this.isPaused && !readerOpen && !lightboxOpen && !document.hidden) {
                    this.currentIndex = (this.currentIndex + 1) % this.items.length;
                    this.updateSlides();
                }
            }, this.INTERVAL_MS);
        },

        resetTimer() {
            if (this.timerId) {
                clearInterval(this.timerId);
                this.timerId = null;
            }
            if (!this.isPaused && this.items.length > 1) {
                this.start();
            }
        },

        stop() {
            if (this.timerId) {
                clearInterval(this.timerId);
                this.timerId = null;
            }
        },

        restartProgressVisual() {
            const bar = document.getElementById('hero-carousel-progress');
            if (!bar) return;
            bar.style.transition = 'none';
            bar.style.width = '0%';
            // Força reflow para reiniciar a animação
            void bar.offsetWidth;
            if (!this.isPaused && !this.isHovered) {
                bar.style.transition = `width ${this.INTERVAL_MS}ms linear`;
                bar.style.width = '100%';
            }
        },

        pauseProgressVisual() {
            const bar = document.getElementById('hero-carousel-progress');
            if (!bar) return;
            const computedWidth = window.getComputedStyle(bar).width;
            bar.style.transition = 'none';
            bar.style.width = computedWidth;
        }
    },

    /**
     * Módulo de Carregamento, Filtragem e Paginação.
     */
    news: {
        allNews: [],
        filteredNews: [],
        currentPage: 1,
        itemsPerPage: 6, // 6 notícias por página (2 linhas completas no layout padrão de 3 colunas)
        currentCategory: 'all',
        currentYear: 'all',
        currentMonth: 'all',
        searchTerm: '',

        CACHE_KEY: 'sme_portal_news_cache_v1',
        filtersBound: false,

        loadEmbeddedFallback() {
            return new Promise((resolve) => {
                if (window.EMBEDDED_NEWS && Array.isArray(window.EMBEDDED_NEWS) && window.EMBEDDED_NEWS.length > 0) {
                    return resolve(window.EMBEDDED_NEWS);
                }
                const s = document.createElement('script');
                s.src = 'news-data.js';
                s.onload = () => resolve(Array.isArray(window.EMBEDDED_NEWS) ? window.EMBEDDED_NEWS : null);
                s.onerror = () => resolve(null);
                document.body.appendChild(s);
            });
        },

        renderInitialDataset(newsData, openDeepLink = true) {
            this.processData(newsData);
            this.setupCategoryPills();
            if (!this.filtersBound) {
                this.setupYearFilter();
                this.setupMonthFilter();
                this.filtersBound = true;
            } else {
                this.populateMonthFilter();
            }
            this.applyFiltersAndRender();
            if (this.spinner) this.spinner.classList.add('hidden');

            if (openDeepLink && !this._deepLinkHandled) {
                this._deepLinkHandled = true;
                try {
                    const params = new URLSearchParams(window.location.search);
                    const targetId = params.get('noticia');
                    if (targetId && this.allNews.some(n => n.id === targetId)) {
                        setTimeout(() => App.reader.open(targetId), 120);
                    }
                } catch (_) {}
            }
        },

        async init() {
            this.container = document.querySelector('.news-preview-container');
            this.paginationContainer = document.getElementById('pagination-controls');
            this.heroContainer = document.getElementById('hero-featured-news');
            this.spinner = this.container?.querySelector('.spinner');
            this.noResultsEl = this.container?.querySelector('.no-results-message');

            if (!this.container) return;

            let renderedFromCache = false;
            let cachedRaw = null;

            // 0. Renderização instantânea via cache local (Stale-While-Revalidate)
            try {
                cachedRaw = localStorage.getItem(this.CACHE_KEY);
                if (cachedRaw) {
                    const cachedData = JSON.parse(cachedRaw);
                    if (Array.isArray(cachedData) && cachedData.length > 0) {
                        this.renderInitialDataset(cachedData, true);
                        renderedFromCache = true;
                    }
                }
            } catch (_) {}

            try {
                let newsData = null;

                // 1. Tenta API do servidor caso esteja rodando sob HTTP
                if (window.location.protocol.startsWith('http')) {
                    try {
                        const apiRes = await fetch('/api/news');
                        if (apiRes.ok) {
                            newsData = await apiRes.json();
                        }
                    } catch (_) {}

                    // 2. Se a API falhar, tenta o arquivo news.json
                    if (!newsData || !Array.isArray(newsData)) {
                        try {
                            const fileRes = await fetch('news.json');
                            if (fileRes.ok) {
                                newsData = await fileRes.json();
                            }
                        } catch (_) {}
                    }
                }

                // 3. Fallback sob demanda (carrega news-data.js apenas se offline ou via file:///)
                if (!newsData || !Array.isArray(newsData) || newsData.length === 0) {
                    newsData = await this.loadEmbeddedFallback();
                }

                if (!newsData || !Array.isArray(newsData) || newsData.length === 0) {
                    if (!renderedFromCache) {
                        throw new Error('Nenhuma fonte de dados de notícias disponível.');
                    }
                    return;
                }

                const freshRaw = JSON.stringify(newsData);
                try { localStorage.setItem(this.CACHE_KEY, freshRaw); } catch (_) {}

                // Só re-renderiza se não veio do cache ou se houve novidades na rede
                if (!renderedFromCache || freshRaw !== cachedRaw) {
                    this.renderInitialDataset(newsData, true);
                }
            } catch (error) {
                console.error('Falha ao carregar notícias:', error);
                if (!renderedFromCache && this.noResultsEl) {
                    this.noResultsEl.innerHTML = `
                        <span>⚠️ Não foi possível carregar as notícias.</span><br>
                        <small style="color: var(--light-text-color); margin-top: 6px; display: inline-block;">
                            Se estiver acessando localmente, inicie o servidor com <code>npm start</code> ou acerte as permissões do navegador.
                        </small>
                    `;
                    this.noResultsEl.classList.remove('hidden');
                }
            } finally {
                if (this.spinner) this.spinner.classList.add('hidden');
            }
        },

        processData(newsData) {
            const unique = Array.from(new Map(newsData.map(a => [a.id || a.link, a])).values());
            // Apenas notícias com status publicado
            this.allNews = unique
                .filter(a => a.published !== false)
                .sort((a, b) => new Date(b.date) - new Date(a.date));
        },

        setupCategoryPills() {
            const container = document.getElementById('category-pills');
            if (!container) return;

            const categories = [
                { id: 'all', label: 'Todas' },
                { id: 'most_read', label: '🔥 Mais Lidas' },
                { id: 'Educação Básica', label: 'Educação Básica' },
                { id: 'Projetos & Inovação', label: 'Projetos & Inovação' },
                { id: 'Premiações', label: 'Premiações' },
                { id: 'Alimentação Escolar', label: 'Alimentação Escolar' },
                { id: 'Eventos', label: 'Eventos' }
            ];

            container.innerHTML = categories.map(cat => {
                const active = cat.id === this.currentCategory ? 'active' : '';
                return `
                    <button class="category-pill ${active}" onclick="App.news.setCategory('${cat.id}', this)">
                        ${cat.label}
                    </button>
                `;
            }).join('');
        },

        setupYearFilter() {
            const select = document.getElementById('year-filter-select');
            if (!select) return;
            // Sincroniza o ano inicial com a opção selecionada no HTML
            this.currentYear = select.value || 'all';
            select.addEventListener('change', (e) => {
                this.currentYear = e.target.value;
                this.currentMonth = 'all';
                this.populateMonthFilter();
                this.currentPage = 1;
                this.applyFiltersAndRender();
            });
        },

        setupMonthFilter() {
            const select = document.getElementById('month-filter-select');
            if (!select) return;
            this.populateMonthFilter();
            select.addEventListener('change', (e) => {
                this.currentMonth = e.target.value;
                this.currentPage = 1;
                this.applyFiltersAndRender();
            });
        },

        populateMonthFilter() {
            const select = document.getElementById('month-filter-select');
            if (!select) return;

            const monthNames = {
                '01': 'Janeiro', '02': 'Fevereiro', '03': 'Março', '04': 'Abril',
                '05': 'Maio', '06': 'Junho', '07': 'Julho', '08': 'Agosto',
                '09': 'Setembro', '10': 'Outubro', '11': 'Novembro', '12': 'Dezembro'
            };

            const baseList = this.currentYear === 'all'
                ? this.allNews
                : this.allNews.filter(item => (item.date || '').startsWith(this.currentYear));

            const counts = {};
            baseList.forEach(item => {
                const m = (item.date || '').match(/^\d{4}-(\d{2})-/);
                if (m && monthNames[m[1]]) {
                    counts[m[1]] = (counts[m[1]] || 0) + 1;
                }
            });

            // Ordena do mês mais recente para o mais antigo (12 -> 01), mostrando apenas meses com notícias
            const availableMonths = Object.keys(counts).sort((a, b) => Number(b) - Number(a));
            if (this.currentMonth !== 'all' && !counts[this.currentMonth]) {
                this.currentMonth = 'all';
            }

            select.innerHTML = `<option value="all">🗓️ Todos os Meses</option>` +
                availableMonths.map(mm =>
                    `<option value="${mm}" ${this.currentMonth === mm ? 'selected' : ''}>${monthNames[mm]} (${counts[mm]})</option>`
                ).join('');
        },

        setCategory(category, btnElement) {
            this.currentCategory = category;
            document.querySelectorAll('.category-pill').forEach(b => b.classList.remove('active'));
            if (btnElement) btnElement.classList.add('active');
            this.currentPage = 1;
            this.applyFiltersAndRender();
        },

        resetAllFilters() {
            this.currentCategory = 'all';
            this.currentYear = 'all';
            this.currentMonth = 'all';
            this.searchTerm = '';
            this.currentPage = 1;

            const searchInput = document.getElementById('search-input');
            if (searchInput) searchInput.value = '';
            const clearBtn = document.getElementById('btn-clear-portal-search');
            if (clearBtn) clearBtn.classList.add('hidden');

            const yearSelect = document.getElementById('year-filter-select');
            if (yearSelect) yearSelect.value = 'all';

            this.populateMonthFilter();
            const monthSelect = document.getElementById('month-filter-select');
            if (monthSelect) monthSelect.value = 'all';

            document.querySelectorAll('.category-pill').forEach((btn, idx) => {
                btn.classList.toggle('active', idx === 0);
            });

            this.applyFiltersAndRender();
        },

        applyFiltersAndRender() {
            let list = [...this.allNews];

            // Filtro de ano
            if (this.currentYear !== 'all') {
                list = list.filter(item => (item.date || '').startsWith(this.currentYear));
            }

            // #5 Filtro de mês (Arquivo Cronológico)
            if (this.currentMonth !== 'all') {
                list = list.filter(item => (item.date || '').slice(5, 7) === this.currentMonth);
            }

            // Filtro de categoria e ordenação especial Mais Lidas
            if (this.currentCategory === 'most_read') {
                // Ordena pelas mais visualizadas
                list = list.sort((a, b) => (b.views || 0) - (a.views || 0));
            } else if (this.currentCategory !== 'all') {
                list = list.filter(item => (item.category || 'Educação Básica') === this.currentCategory);
            }

            // Filtro de busca
            if (this.searchTerm) {
                const term = this.searchTerm.toLowerCase();
                list = list.filter(item => 
                    (item.title || '').toLowerCase().includes(term) ||
                    (item.description || '').toLowerCase().includes(term)
                );
            }

            this.filteredNews = list;

            const badge = document.getElementById('news-count-badge');
            if (badge) {
                const count = this.filteredNews.length;
                badge.textContent = `${count} ${count === 1 ? 'notícia encontrada' : 'notícias encontradas'}`;
            }

            this.renderHeroAndGrid();
        },

        renderHeroAndGrid() {
            // Limpa cards atuais
            const existing = this.container.querySelectorAll('.news-card');
            existing.forEach(c => c.remove());

            if (this.filteredNews.length === 0) {
                if (this.noResultsEl) this.noResultsEl.classList.remove('hidden');
                if (this.heroContainer) this.heroContainer.classList.add('hidden');
                if (this.paginationContainer) this.paginationContainer.innerHTML = '';
                return;
            }

            if (this.noResultsEl) this.noResultsEl.classList.add('hidden');

            let gridItems = [...this.filteredNews];

            // Renderizar Carrossel Automático de Destaques na página 1 e sem busca/filtro específico
            const moreDivider = document.getElementById('more-news-divider');
            if (this.currentPage === 1 && !this.searchTerm && this.currentCategory === 'all' && this.currentMonth === 'all') {
                const carouselItems = App.carousel.selectItems(gridItems);
                if (carouselItems.length > 0) {
                    App.carousel.render(this.heroContainer, carouselItems);
                    if (moreDivider) moreDivider.classList.toggle('hidden', gridItems.length === 0);
                } else {
                    App.carousel.stop();
                    if (this.heroContainer) this.heroContainer.classList.add('hidden');
                    if (moreDivider) moreDivider.classList.add('hidden');
                }
            } else {
                App.carousel.stop();
                if (this.heroContainer) this.heroContainer.classList.add('hidden');
                if (moreDivider) moreDivider.classList.add('hidden');
            }

            // Paginação da Grade (4 Colunas)
            const totalPages = Math.ceil(gridItems.length / this.itemsPerPage);
            if (this.currentPage > totalPages) this.currentPage = 1;

            const startIndex = (this.currentPage - 1) * this.itemsPerPage;
            const endIndex = startIndex + this.itemsPerPage;
            const pageNews = gridItems.slice(startIndex, endIndex);

            // Ajusta o layout do grid quando houver poucos cards (evita grandes vazios à direita)
            if (this.container) {
                this.container.classList.remove('has-1-card', 'has-2-cards', 'has-3-cards');
                if (pageNews.length === 1) {
                    this.container.classList.add('has-1-card');
                } else if (pageNews.length === 2) {
                    this.container.classList.add('has-2-cards');
                } else if (pageNews.length === 3) {
                    this.container.classList.add('has-3-cards');
                }
            }

            const gridHtml = pageNews.map(article => this.createArticleHtml(article)).join('');

            if (this.noResultsEl) {
                this.noResultsEl.insertAdjacentHTML('beforebegin', gridHtml);
            } else {
                this.container.insertAdjacentHTML('beforeend', gridHtml);
            }

            App.ui.animateCardsOnLoad();
            App.ui.initShowMore();
            this.renderPagination(totalPages);
        },

        resolveImageUrl(url) {
            if (!url || typeof url !== 'string') return '';
            const trimmed = url.trim();
            if (!trimmed) return '';
            // Converte '/uploads/...' em 'uploads/...' para funcionar em HTTP, file:/// e subpastas
            if (trimmed.startsWith('/uploads/')) {
                return trimmed.slice(1);
            }
            return trimmed;
        },

        buildHeroSlideHtml(article, index, isActive) {
            const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=800&q=80';
            const readingTime = this.calcReadingTime(article.description);
            const allImages = [article.imageUrl, ...(article.gallery || [])]
                .filter(Boolean)
                .map(url => this.resolveImageUrl(url));
            const mainImage = allImages[0] || fallbackImg;
            const encodedGallery = encodeURIComponent(JSON.stringify(allImages));
            const safeTitle = (article.title || '').replace(/'/g, "\\'");

            const galleryStripHtml = allImages.length > 1 ? `
                <div class="card-gallery-strip" aria-label="Fotos da matéria" onclick="event.stopPropagation()">
                    ${allImages.slice(0, 5).map((img, idx) => `
                        <button type="button" class="card-gallery-thumb-btn" onclick="App.news.openGallery('${encodedGallery}', '${safeTitle}', ${idx}); App.views.record('${article.id}');" title="Ver foto ${idx + 1} em alta resolução">
                            <img src="${img}" alt="Miniatura ${idx + 1}" loading="lazy" onerror="this.src='${fallbackImg}'">
                        </button>
                    `).join('')}
                    ${allImages.length > 5 ? `
                        <button type="button" class="card-gallery-more-btn" onclick="App.news.openGallery('${encodedGallery}', '${safeTitle}', 5); App.views.record('${article.id}');" title="Ver mais ${allImages.length - 5} fotos">
                            +${allImages.length - 5}
                        </button>
                    ` : ''}
                </div>
            ` : '';

            const hasExternal = Boolean(article.link && article.link !== '#' && article.link.trim() !== '');
            const heroReadAction = `onclick="App.reader.open('${article.id}')"`;
            const heroBtnText = (article.readMoreText && article.readMoreText !== 'Leia Mais')
                ? `${article.readMoreText} →`
                : '📖 Ler Matéria Completa →';
            const badgeLabel = article.featured ? '⭐ Destaque Especial' : '🎠 Últimas Notícias';
            const isRecent = this.isRecentNews(article.date);
            const newBadgeHtml = isRecent ? '<span class="badge-new-news" title="Publicada nos últimos 7 dias">✨ NOVA</span>' : '';
            const hasVideo = Boolean(this.getYouTubeEmbedUrl(article.videoUrl));
            const videoBadgeHtml = hasVideo ? '<span class="badge-video-news" title="Esta matéria contém vídeo do YouTube">▶️ Vídeo</span>' : '';

            return `
                <div class="hero-carousel-slide ${isActive ? 'active' : ''}" data-slide-index="${index}" aria-hidden="${!isActive}">
                    <div class="hero-card">
                        <div class="hero-media-wrapper">
                            <div class="hero-img-wrapper card-img-container"
                                 onclick="App.reader.open('${article.id}')"
                                 title="Clique para ler a matéria completa e ver as fotos">
                                <img src="${mainImage}" alt="${article.altText || article.title}" ${isActive ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null; this.src='${fallbackImg}'">
                                <span class="badge-category-overlay">📂 ${article.category || 'Educação Básica'}</span>
                                ${allImages.length > 1 ? `<span class="badge-gallery-count">📸 +${allImages.length - 1} fotos</span>` : ''}
                            </div>
                            ${galleryStripHtml}
                        </div>
                        <div class="hero-content">
                            <div class="hero-badge-row">
                                ${newBadgeHtml}
                                ${videoBadgeHtml}
                                <span class="badge-hero ${article.featured ? '' : 'badge-carousel-auto'}">${badgeLabel}</span>
                                <span class="reading-time">⏱️ ${readingTime}</span>
                                <span class="badge-views">👁️ ${article.views || 0} acessos</span>
                            </div>
                            <h2 class="hero-title">
                                <a href="javascript:void(0)" ${heroReadAction}>${article.title}</a>
                            </h2>
                            <time class="news-date" style="margin-bottom: 12px; font-weight: 600;">📅 ${article.displayDate || article.date}</time>
                            <div class="hero-desc news-description" ${heroReadAction} style="cursor: pointer;">${this.formatDescription(article.description)}</div>
                            <div class="reaction-bar" aria-label="Reações à matéria" style="margin-bottom: 14px;">
                                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'love', this)" title="Adorei">
                                    <span class="emoji-icon">❤️</span>
                                    <span class="reaction-count">${(article.reactions && article.reactions.love) || 0}</span>
                                </button>
                                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'clap', this)" title="Parabéns">
                                    <span class="emoji-icon">👏</span>
                                    <span class="reaction-count">${(article.reactions && article.reactions.clap) || 0}</span>
                                </button>
                                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'idea', this)" title="Inspirador">
                                    <span class="emoji-icon">💡</span>
                                    <span class="reaction-count">${(article.reactions && article.reactions.idea) || 0}</span>
                                </button>
                                <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'party', this)" title="Comemorar">
                                    <span class="emoji-icon">🎉</span>
                                    <span class="reaction-count">${(article.reactions && article.reactions.party) || 0}</span>
                                </button>
                            </div>
                            <div class="hero-footer">
                                <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                                    <button type="button" class="btn-card-read" ${heroReadAction} style="padding: 10px 18px; font-size: 0.95rem;">
                                        ${heroBtnText}
                                    </button>
                                </div>
                                <div style="display: flex; gap: 8px;">
                                    <button class="card-tool-btn" onclick="App.speech.speak('${encodeURIComponent(article.title + '. ' + article.description)}'); App.views.record('${article.id}')" title="Ouvir em voz alta">
                                        🔊 Ouvir
                                    </button>
                                    <a href="https://api.whatsapp.com/send?text=${encodeURIComponent(article.title + ' - ' + App.reader.getDirectLink(article.id))}" target="_blank" rel="noopener noreferrer" class="card-tool-btn btn-whatsapp" onclick="App.views.record('${article.id}')" title="Compartilhar no WhatsApp">
                                        💬 WhatsApp
                                    </a>
                                    <button class="card-tool-btn" onclick="App.share.copy(App.reader.getDirectLink('${article.id}'))" title="Copiar link direto desta notícia">
                                        📋 Copiar
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        },

        createArticleHtml(article) {
            let title = article.title;
            let description = article.description;

            if (this.searchTerm) {
                const regex = new RegExp(`(${this.escapeRegex(this.searchTerm)})`, 'gi');
                title = title.replace(regex, '<mark>$1</mark>');
                description = description.replace(regex, '<mark>$1</mark>');
            }

            const fallbackImg = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=500&q=80';
            const readingTime = this.calcReadingTime(article.description);
            const encodedText = encodeURIComponent(`${article.title}. ${article.description}`);
            const encodedShare = encodeURIComponent(`${article.title} - ${App.reader.getDirectLink(article.id)}`);
            const allImages = [article.imageUrl, ...(article.gallery || [])]
                .filter(Boolean)
                .map(url => this.resolveImageUrl(url));
            const mainImage = allImages[0] || fallbackImg;
            const encodedGallery = encodeURIComponent(JSON.stringify(allImages));
            const safeTitle = (article.title || '').replace(/'/g, "\\'");

            const galleryStripHtml = allImages.length > 1 ? `
                <div class="card-gallery-strip" aria-label="Fotos adicionais da matéria" onclick="event.stopPropagation()">
                    ${allImages.slice(0, 4).map((img, idx) => `
                        <button type="button" class="card-gallery-thumb-btn" onclick="App.news.openGallery('${encodedGallery}', '${safeTitle}', ${idx}); App.views.record('${article.id}');" title="Ver foto ${idx + 1} em alta resolução">
                            <img src="${img}" alt="Miniatura ${idx + 1}" loading="lazy" onerror="this.src='${fallbackImg}'">
                        </button>
                    `).join('')}
                    ${allImages.length > 4 ? `
                        <button type="button" class="card-gallery-more-btn" onclick="App.news.openGallery('${encodedGallery}', '${safeTitle}', 4); App.views.record('${article.id}');" title="Ver mais ${allImages.length - 4} fotos">
                            +${allImages.length - 4}
                        </button>
                    ` : ''}
                </div>
            ` : '';

            const hasExternal = article.link && article.link !== '#' && article.link.trim() !== '';
            const catName = article.category || 'Educação Básica';
            const catClass = this.getCategoryClass(catName);
            const shortDate = this.formatShortDate(article.date, article.displayDate);
            const isRecent = this.isRecentNews(article.date);
            const newBadgeHtml = isRecent ? '<span class="badge-new-news" title="Publicada nos últimos 7 dias">✨ NOVA</span>' : '';
            const hasVideo = Boolean(this.getYouTubeEmbedUrl(article.videoUrl));
            const videoBadgeHtml = hasVideo ? '<span class="badge-video-news" title="Esta matéria contém vídeo do YouTube">▶️ Vídeo</span>' : '';

            return `
                <article class="news-card">
                    <div class="news-card-media-col">
                        <div class="card-img-container" onclick="App.reader.open('${article.id}')" title="Clique para ler a notícia completa">
                            <img src="${mainImage}"
                                 alt="${article.altText || article.title}"
                                 loading="lazy"
                                 decoding="async"
                                 onerror="this.onerror=null; this.src='${fallbackImg}'">
                            ${isRecent ? '<span class="badge-new-news badge-new-overlay" title="Publicada nos últimos 7 dias">✨ NOVA</span>' : ''}
                            ${hasVideo ? '<span class="badge-video-news badge-video-overlay" title="Contém vídeo do YouTube">▶️ Vídeo</span>' : ''}
                            <span class="badge-category-overlay">📂 ${catName}</span>
                            ${allImages.length > 1 ? `<span class="badge-gallery-count">📸 +${allImages.length - 1} fotos</span>` : ''}
                        </div>
                        ${galleryStripHtml}
                    </div>
                    <div class="news-content">
                        <div class="official-card-header">
                            <div class="official-card-badges">
                                ${newBadgeHtml}
                                ${videoBadgeHtml}
                                <span class="card-category-pill ${catClass}">${catName}</span>
                            </div>
                            <span class="official-card-date">${shortDate}</span>
                        </div>
                        <div class="card-meta">
                            <span class="news-date">📅 ${article.displayDate || article.date}</span>
                            <span class="reading-time">⏱️ ${readingTime}</span>
                            <span class="badge-views">👁️ ${article.views || 0}</span>
                        </div>
                        <h3 class="news-title" onclick="App.reader.open('${article.id}')" title="Clique para ler a matéria completa">${title}</h3>
                        <div class="news-description" onclick="App.reader.open('${article.id}')" style="cursor: pointer;">${this.formatDescription(description)}</div>
                        
                        <div class="reaction-bar" aria-label="Reações à matéria" onclick="event.stopPropagation()">
                            <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'love', this)" title="Adorei">
                                <span class="emoji-icon">❤️</span>
                                <span class="reaction-count">${(article.reactions && article.reactions.love) || 0}</span>
                            </button>
                            <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'clap', this)" title="Parabéns">
                                <span class="emoji-icon">👏</span>
                                <span class="reaction-count">${(article.reactions && article.reactions.clap) || 0}</span>
                            </button>
                            <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'idea', this)" title="Inspirador">
                                <span class="emoji-icon">💡</span>
                                <span class="reaction-count">${(article.reactions && article.reactions.idea) || 0}</span>
                            </button>
                            <button type="button" class="reaction-btn" onclick="App.reactions.react('${article.id}', 'party', this)" title="Comemorar">
                                <span class="emoji-icon">🎉</span>
                                <span class="reaction-count">${(article.reactions && article.reactions.party) || 0}</span>
                            </button>
                        </div>
                        
                        <div class="card-actions-row">
                            <button type="button" class="btn-official-readmore" onclick="App.reader.open('${article.id}')">
                                Leia Mais...
                            </button>
                            <button type="button" class="btn-card-read" onclick="App.reader.open('${article.id}')">
                                📖 Ler Matéria Completa →
                            </button>
                        </div>

                        <!-- Barra de Ferramentas / Social / Voz -->
                        <div class="card-tools-bar">
                            <button class="card-tool-btn" onclick="event.preventDefault(); App.speech.speak('${encodedText}'); App.views.record('${article.id}')" title="Ouvir notícia">
                                🔊 Ouvir
                            </button>
                            <a href="https://api.whatsapp.com/send?text=${encodedShare}" target="_blank" rel="noopener noreferrer" class="card-tool-btn btn-whatsapp" onclick="event.stopPropagation(); App.views.record('${article.id}')" title="Compartilhar no WhatsApp">
                                💬 WhatsApp
                            </a>
                            <button class="card-tool-btn" onclick="event.preventDefault(); event.stopPropagation(); App.share.copy(App.reader.getDirectLink('${article.id}'))" title="Copiar link direto da notícia">
                                📋 Copiar
                            </button>
                        </div>
                    </div>
                </article>
            `;
        },

        getCategoryClass(category) {
            const c = (category || '').toLowerCase();
            if (c.includes('educa')) return 'cat-educacao';
            if (c.includes('projet') || c.includes('inova')) return 'cat-projetos';
            if (c.includes('premi') || c.includes('destaq')) return 'cat-premiacoes';
            if (c.includes('aliment') || c.includes('merend')) return 'cat-alimentacao';
            if (c.includes('event')) return 'cat-eventos';
            return 'cat-geral';
        },

        getYouTubeEmbedUrl(url) {
            if (!url || typeof url !== 'string') return '';
            const match = url.trim().match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
            return match ? `https://www.youtube.com/embed/${match[1]}?rel=0` : '';
        },

        isRecentNews(dateStr, maxDays = 7) {
            if (!dateStr || typeof dateStr !== 'string') return false;
            const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (!match) return false;
            const newsDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const diffDays = Math.floor((today - newsDate) / (1000 * 60 * 60 * 24));
            return diffDays >= 0 && diffDays <= maxDays;
        },

        formatShortDate(dateStr, displayDate) {
            if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
                const [y, m, d] = dateStr.slice(0, 10).split('-');
                return `${d}/${m}/${y}`;
            }
            return displayDate || dateStr || '';
        },

        openGallery(encodedImages, title, startIndex = 0) {
            try {
                const images = JSON.parse(decodeURIComponent(encodedImages));
                App.lightbox.open(images, startIndex, title);
            } catch (_) {
                App.lightbox.open([decodeURIComponent(encodedImages)], startIndex, title);
            }
        },

        
        formatDescription(text) {
            if (!text) return '';
            let safe = text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
            // Negrito **texto**
            safe = safe.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            // Itálico *texto*
            safe = safe.replace(/\*(.*?)\*/g, '<em>$1</em>');
            // Links [texto](url)
            safe = safe.replace(/\[(.*?)\]\((https?:\/\/[^\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
            // Citação > "texto"
            safe = safe.replace(/^> "(.*?)"/gm, '<blockquote style="border-left: 3px solid var(--primary-color); padding-left: 8px; margin: 4px 0; font-style: italic; color: var(--light-text-color);">$1</blockquote>');
            return safe;
        },

        calcReadingTime(text) {
            if (!text) return '1 min';
            const words = text.trim().split(/\s+/).length;
            const minutes = Math.max(1, Math.ceil(words / 150));
            return `${minutes} min`;
        },

        renderPagination(totalPages) {
            if (!this.paginationContainer) return;

            if (totalPages <= 1) {
                this.paginationContainer.innerHTML = '';
                return;
            }

            let html = `
                <button class="pagination-btn" ${this.currentPage === 1 ? 'disabled' : ''} onclick="App.news.changePage(${this.currentPage - 1})">
                    ◀ Anterior
                </button>
                <div class="pagination-numbers">
            `;

            for (let i = 1; i <= totalPages; i++) {
                html += `
                    <button class="pagination-number ${i === this.currentPage ? 'active' : ''}" onclick="App.news.changePage(${i})">
                        ${i}
                    </button>
                `;
            }

            html += `
                </div>
                <button class="pagination-btn" ${this.currentPage === totalPages ? 'disabled' : ''} onclick="App.news.changePage(${this.currentPage + 1})">
                    Próxima ▶
                </button>
                <span class="pagination-page-info">Página ${this.currentPage} de ${totalPages}</span>
            `;

            this.paginationContainer.innerHTML = html;
        },

        changePage(page) {
            this.currentPage = page;
            this.renderHeroAndGrid();

            const section = document.querySelector('.latest-news');
            if (section) section.scrollIntoView({ behavior: 'smooth' });
        },

        escapeRegex(str) {
            return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }
    },

    /**
     * Módulo de Acessibilidade - Text-to-Speech (Leitura em Voz Alta).
     */
    speech: {
        currentUtterance: null,

        speak(encodedText) {
            if (!('speechSynthesis' in window)) {
                App.ui.showToast('Seu navegador não suporta leitura em voz alta.', 'info');
                return;
            }

            const text = decodeURIComponent(encodedText);

            if (window.speechSynthesis.speaking) {
                window.speechSynthesis.cancel();
                App.ui.showToast('Leitura pausada.', 'info', 1500);
                return;
            }

            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'pt-BR';
            utterance.rate = 1.05;

            utterance.onstart = () => {
                App.ui.showToast('Lendo notícia em voz alta... (clique novamente para parar)', 'info', 3000);
            };

            utterance.onend = () => {
                this.currentUtterance = null;
            };

            this.currentUtterance = utterance;
            window.speechSynthesis.speak(utterance);
        }
    },

    /**
     * Módulo de Compartilhamento Social.
     */
    share: {
        async copy(link) {
            try {
                await navigator.clipboard.writeText(link);
                App.ui.showToast('Link copiado para a área de transferência!', 'success');
            } catch (_) {
                const input = document.createElement('input');
                input.value = link;
                document.body.appendChild(input);
                input.select();
                document.execCommand('copy');
                document.body.removeChild(input);
                App.ui.showToast('Link copiado!', 'success');
            }
        }
    },

    /**
     * Módulo de Busca e Filtro em Tempo Real.
     */
    filter: {
        init() {
            this.searchInput = document.getElementById('search-input');
            this.clearBtn = document.getElementById('btn-clear-portal-search');
            if (!this.searchInput) return;

            this.searchInput.addEventListener('input', this.debounce((e) => {
                const val = e.target.value.trim();
                App.news.searchTerm = val;
                App.news.currentPage = 1;
                App.news.applyFiltersAndRender();
                if (this.clearBtn) {
                    this.clearBtn.classList.toggle('hidden', val.length === 0);
                }
            }, 200));

            // Atalhos de teclado (Ctrl+K ou / para focar a barra de busca)
            document.addEventListener('keydown', (e) => {
                const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
                if ((e.key === '/' && !isInput) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
                    e.preventDefault();
                    this.searchInput.focus();
                    this.searchInput.select();
                }
            });
        },

        clearSearch() {
            if (this.searchInput) {
                this.searchInput.value = '';
                this.searchInput.dispatchEvent(new Event('input'));
                this.searchInput.focus();
            }
            if (this.clearBtn) {
                this.clearBtn.classList.add('hidden');
            }
        },

        quickSearch(term) {
            if (!this.searchInput) return;
            this.searchInput.value = term;
            this.searchInput.dispatchEvent(new Event('input'));
            const grid = document.querySelector('.news-preview-container');
            if (grid) {
                grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        },

        debounce(func, delay) {
            let timeoutId;
            return (...args) => {
                clearTimeout(timeoutId);
                timeoutId = setTimeout(() => func.apply(this, args), delay);
            };
        }
    },

    /**
     * Módulo de UI e Animações.
     */
    ui: {
        init() {
            this.initBackToTop();
            this.initGridColumns();
            this.initStickyFilters();
        },

        initStickyFilters() {
            const bar = document.querySelector('.compact-filters-bar');
            if (!bar) return;
            const onScroll = () => {
                const stuck = window.scrollY > 90 && bar.getBoundingClientRect().top <= 2;
                bar.classList.toggle('is-stuck', stuck);
            };
            window.addEventListener('scroll', onScroll, { passive: true });
            onScroll();
        },

        changeGridColumns(mode) {
            const container = document.querySelector('.news-preview-container');
            if (!container) return;
            const normalized = String(mode || 'official');
            container.classList.remove('view-official', 'cols-2', 'cols-3', 'cols-4');
            if (normalized === 'official') {
                container.classList.add('view-official');
            } else {
                container.classList.add(`cols-${normalized}`);
            }
            document.querySelectorAll('.btn-layout-toggle').forEach(btn => {
                btn.classList.toggle('active', String(btn.dataset.cols) === normalized);
            });
            try {
                localStorage.setItem('preferred_portal_view_v2', normalized);
            } catch (_) {}
        },

        initGridColumns() {
            let savedMode = 'official';
            try {
                const stored = localStorage.getItem('preferred_portal_view_v2');
                if (stored) savedMode = stored;
            } catch (_) {}
            this.changeGridColumns(savedMode);
        },

        animateCardsOnLoad() {
            const cards = document.querySelectorAll('.news-card');
            cards.forEach((card, i) => {
                card.style.animationDelay = `${i * 60}ms`;
                card.classList.add('visible');
            });
        },

        initShowMore() {
            document.querySelectorAll('.news-card').forEach(card => {
                const desc = card.querySelector('.news-content p');
                if (!desc || card.querySelector('.show-more-btn')) return;

                const wrapper = document.createElement('div');
                wrapper.className = 'text-wrapper';
                desc.parentNode.insertBefore(wrapper, desc);
                wrapper.appendChild(desc);

                if (desc.scrollHeight > desc.clientHeight) {
                    const btn = document.createElement('button');
                    btn.textContent = 'Mostrar mais';
                    btn.className = 'show-more-btn';
                    wrapper.appendChild(btn);

                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const isExpanded = desc.classList.toggle('expanded');
                        btn.textContent = isExpanded ? 'Mostrar menos' : 'Mostrar mais';
                        desc.style.maxHeight = isExpanded ? `${desc.scrollHeight}px` : null;
                    });
                }
            });
        },

        initBackToTop() {
            const btn = document.getElementById('back-to-top');
            if (!btn) return;

            window.addEventListener('scroll', () => {
                btn.classList.toggle('visible', window.scrollY > 300);
            });

            btn.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        },

        showToast(message, type = 'info', duration = 3000) {
            const container = document.getElementById('toast-container');
            if (!container) return;

            const toast = document.createElement('div');
            toast.className = `toast ${type}`;

            let icon = 'ℹ️';
            if (type === 'success') icon = '✅';
            else if (type === 'error') icon = '❌';

            toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-message">${message}</span>`;
            container.appendChild(toast);

            setTimeout(() => toast.remove(), duration);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => App.init());
