document.addEventListener('DOMContentLoaded', () => {
    // Session cache for image sizes to make reopening modals instant
    const SESSION_SIZE_CACHE = {};
    
    const imageGallery = document.getElementById('imageGallery');
    const imgUrlInput = document.getElementById('imgUrl');
    const loadBtn = document.getElementById('loadBtn');
    
    const categorySelect = document.getElementById('categorySelect');
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const tagModules = document.getElementById('tagModules');

    // Utility to show beautiful toast notifications
    const showToast = (message, type = 'info') => {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `<span>${type === 'error' ? '⚠️' : 'ℹ️'}</span> ${message}`;
        
        container.appendChild(toast);
        
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateX(20px)';
            setTimeout(() => toast.remove(), 400);
        }, 3000);
    };

    // Utility to log activity to backend
    const logActivity = (type, details) => {
        fetch('/api/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action_type: type, details: details })
        }).catch(e => console.error('Error logging activity:', e));
    };

    // Log the page visit
    logActivity('visit', 'User visited the Image Hub');

    // Dynamically display related tag modules based on current search
    const updateTagModules = (keyword, category) => {
        const categoryTags = {
            nature: ['Forest', 'Mountain', 'River', 'Ocean', 'Trees', 'Sunset', 'Landscape', 'Wildlife', 'Waterfall', 'Desert'],
            agriculture: ['Farming', 'Farming Field', 'Farmer', 'Tractor', 'Crops', 'Irrigation', 'Harvest', 'Greenhouse'],
            technology: ['Cyber', 'Computer', 'AI', 'Robot', 'Coding', 'Circuit', 'Innovation', 'Future'],
            architecture: ['Building', 'Modern', 'Interior', 'Urban', 'Skyscraper', 'Bridge', 'House', 'Monument'],
            animals: ['Tiger', 'Elephant', 'Lion', 'Wolf', 'Bird', 'Eagle', 'Owl', 'Parrot', 'Penguin', 'Flamingo', 'Wildlife'],
            fantasy: ['Magic', 'Dragon', 'Castle', 'Fairy', 'Knight', 'Spell', 'Legend', 'Space'],
            birds: ['Eagle', 'Owl', 'Parrot', 'Penguin', 'Flamingo', 'Hummingbird', 'Swan', 'Peacock', 'Macaw'],
            space: ['Rocket', 'Planet', 'Galaxy', 'Astronaut', 'NASA', 'Mars', 'Moon', 'Satellite', 'Telescope', 'Star']
        };

        // Advanced Keyword Dictionary for smarter related tags
        const keywordDictionary = {
            'farming': ['Agrifarming', 'Small Farming', 'Garden', 'Terrace Garden', 'Farming Field', 'Farmer', 'Irrigation', 'Harvest'],
            'agriculture': ['Farming', 'Field', 'Crops', 'Tractor', 'Greenhouse', 'Fertilizer', 'Organic'],
            'city': ['Urban', 'Skyscraper', 'Street', 'Night Life', 'Modern Building', 'Downtown', 'Architecture'],
            'nature': ['Forest', 'Mountain', 'River', 'Ocean', 'Landscape', 'Wildlife', 'Sunset', 'Park']
        };

        let activeTags = [];
        const lowKey = keyword ? keyword.toLowerCase() : null;
        const effectiveCategory = category || lowKey;
        
        if (effectiveCategory && categoryTags[effectiveCategory]) {
            activeTags = categoryTags[effectiveCategory];
        } else if (lowKey && keywordDictionary[lowKey]) {
            // Case 1: Broad keyword has a specific dictionary entry
            activeTags = keywordDictionary[lowKey];
        } else if (keyword) {
            // Case 2: Generic fallback using suffixes
            const upKey = keyword.charAt(0).toUpperCase() + keyword.slice(1);
            const suffixes = ['HD', 'Photography', 'Background', 'Close up', 'Creative'];
            activeTags = suffixes
                .filter(s => !keyword.toLowerCase().includes(s.toLowerCase()))
                .map(s => s === 'HD' || s === 'Photography' ? `${upKey} ${s}` : `${s} ${upKey}`);
            
            if (activeTags.length === 0) activeTags = [`Beautiful ${upKey}`, `${upKey} Art`, `Amazing ${upKey}`];
        } else {
            activeTags = ['Trending', 'Aesthetic', 'Wallpaper', 'HD', 'Nature', 'Animals', 'City'];
        }

        tagModules.innerHTML = ''; 
        activeTags.forEach(tag => {
            const btn = document.createElement('button');
            btn.className = 'tag-btn';
            btn.textContent = tag;
            
            // Highlight if this is the current search
            if (keyword && tag.toLowerCase() === keyword.toLowerCase()) {
                btn.classList.add('active');
            }
            
            // Search instantly when clicked
            btn.onclick = () => {
                // Clear active states
                document.querySelectorAll('.tag-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                searchInput.value = tag;
                performSearch();
            };
            tagModules.appendChild(btn);
        });
    };

    // Initialize with a default or current category
    updateTagModules('', 'agriculture');

    // Proxy and direct download logic
    const downloadImage = (url, extension = 'jpg', fileName = 'image_hub_download') => {
        if (!url) return;

        // Use proxy to bypass CORS for clean "Save As" on mobile and desktop
        const proxyUrl = `${window.location.origin}/download?url=${encodeURIComponent(url)}&ext=${extension}&name=${encodeURIComponent(fileName)}`;
        
        // Use hidden anchor for triggered download
        const a = document.createElement('a');
        a.href = proxyUrl;
        a.download = `${fileName}.${extension}`;
        document.body.appendChild(a);
        
        // Small delay to ensure mobile browser registers the intent
        setTimeout(() => {
            a.click();
            document.body.removeChild(a);
        }, 100);
    };

    const modal = document.getElementById('imageModal');
    const closeBtn = document.querySelector('.close-btn');
    const modalImg = document.getElementById('modalImg');
    const modalName = document.getElementById('modalName');
    const modalSize = document.getElementById('modalSize');
    const modalDownloadBtn = document.getElementById('modalDownloadBtn');
    const modalMoreBtn = document.getElementById('modalMoreBtn');

    const openDetailsModal = (url, keyword, index) => {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden'; // Prevent background scrolling
        
        // Reset modal content scroll position
        const mContent = modal.querySelector('.modal-content');
        if (mContent) mContent.scrollTop = 0;

        modalImg.src = url;
        
        const miniGalleryContainer = document.getElementById('miniGalleryContainer');
        if (miniGalleryContainer) miniGalleryContainer.style.display = 'none';
        
        if (modalMoreBtn) modalMoreBtn.innerHTML = '🔄 Find More Like This';
        
        const displayName = keyword.charAt(0).toUpperCase() + keyword.slice(1);
        modalName.textContent = `${displayName} Image 00${index}`;
        
        // Smart Query cleaning: Remove numbers and common technical suffixes for better suggestions
        let cleanKeyword = keyword.replace(/\d+/g, '').trim(); 
        let strictRelatedQuery = cleanKeyword; 
        
        if (url.includes('wikimedia')) {
             const parts = url.split('/');
             const lastPart = parts[parts.length-1];
             // Extract text part before any numbers or extensions
             const textPart = lastPart.split(/[0-9.]/)[0].replace(/_/g, ' ');
             if (textPart.length > 3 && !textPart.toLowerCase().includes('image')) {
                 strictRelatedQuery = `${cleanKeyword} ${textPart}`.trim();
             }
        }
        
        // Exclude technical diagrams for cleaner results
        const exclusionTerms = "-graph -diagram -chart -plot -technical -statistic -map";
        const finalSuggestQuery = `${strictRelatedQuery} ${exclusionTerms}`;
        
        modalSize.textContent = "Calculating...";
        
        const formatSize = (bytes) => {
            if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
            if (bytes >= 1024) return (bytes / 1024).toFixed(2) + ' KB';
            return bytes + ' Bytes';
        };

        const updateSize = (tgtUrl) => {
            if (SESSION_SIZE_CACHE[tgtUrl]) {
                modalSize.textContent = SESSION_SIZE_CACHE[tgtUrl];
                return;
            }
            modalSize.textContent = 'Calculating...';
            const proxiedUrl = `${window.location.origin}/download?url=${encodeURIComponent(tgtUrl)}&inline=1`;
            
            fetch(proxiedUrl, { method: 'HEAD' })
                .then(res => {
                    if (!res.ok) throw new Error('Proxy HEAD error');
                    const length = res.headers.get('Content-Length');
                    const lenInt = parseInt(length);
                    if (length && lenInt > 0) {
                        modalSize.textContent = formatSize(lenInt);
                        SESSION_SIZE_CACHE[tgtUrl] = modalSize.textContent;
                    } else {
                        throw new Error('No Content-Length in HEAD');
                    }
                }).catch(() => {
                    fetch(proxiedUrl).then(r => {
                        if (!r.ok) throw new Error('Proxy GET error');
                        return r.blob();
                    }).then(blob => {
                        if (blob.size > 0) {
                            modalSize.textContent = formatSize(blob.size);
                            SESSION_SIZE_CACHE[tgtUrl] = modalSize.textContent;
                        } else {
                            modalSize.textContent = "Size Unavailable";
                        }
                    }).catch(err => {
                        console.warn('Size calculation failed:', err);
                        modalSize.textContent = "Size Unavailable";
                    });
                });
        };

        const getUrlForQuality = (baseUrl, quality) => {
            if (!baseUrl.includes('wikimedia') || !baseUrl.includes('/thumb/')) return baseUrl;
            
            if (quality === 'high') {
                return baseUrl.replace(/\/thumb\//, '/').replace(/\/\d+px-[^\/]+$/, '');
            }
            if (quality === 'medium') {
                // High-Quality thumb (1024px instead of 500px)
                return baseUrl.replace(/\/\d+px-/, '/1024px-');
            }
            if (quality === 'low') {
                return baseUrl.replace(/\/\d+px-/, '/250px-');
            }
            return baseUrl;
        };

        // Fail-Safe: If an HD or SD quality fails, fallback to the original thumbnail!
        modalImg.onerror = () => {
            if (modalImg.src !== url) {
                console.log('Quality failed, falling back to original thumbnail...');
                modalImg.src = url;
                updateSize(url);
            }
        };

        const fSelect = document.getElementById('modalFormatSelect');
        if (fSelect) {
            fSelect.onchange = () => {
                const currentUrl = getUrlForQuality(url, qSelect ? qSelect.value : 'medium');
                updateSize(currentUrl);
            };
        }

        const qSelect = document.getElementById('modalQualitySelect');
        if (qSelect) {
            qSelect.value = 'medium';
            qSelect.onchange = () => {
                const newUrl = getUrlForQuality(url, qSelect.value);
                // Proxy the preview to ensure it loads reliably!
                modalImg.src = `/download?url=${encodeURIComponent(newUrl)}&inline=1`;
                updateSize(newUrl);
            };
        }

        const startUrl = getUrlForQuality(url, 'medium');
        modalImg.src = `/download?url=${encodeURIComponent(startUrl)}&inline=1`;
        updateSize(startUrl);

        const triggerCurrentDownload = () => {
            if (modalDownloadBtn.disabled) return;

            const qSelect = document.getElementById('modalQualitySelect');
            const finalUrl = qSelect ? getUrlForQuality(url, qSelect.value) : url;
            const ext = document.getElementById('modalFormatSelect') ? document.getElementById('modalFormatSelect').value : 'jpg';
            const cleanName = modalName.textContent.replace(/\s+/g, '_').toLowerCase();
            
            // Debounce to prevent multiple simultaneous downloads
            modalDownloadBtn.disabled = true;
            modalDownloadBtn.style.opacity = '0.5';
            const originalHtml = modalDownloadBtn.innerHTML;
            modalDownloadBtn.innerHTML = '⏳ Preparing...';
            
            showToast('Download started...', 'info');
            downloadImage(finalUrl, ext, cleanName);
            
            // Use logActivity to track the specific download action
            logActivity('download', `User initiated download for: ${cleanName}`);

            setTimeout(() => {
                modalDownloadBtn.disabled = false;
                modalDownloadBtn.style.opacity = '1';
                modalDownloadBtn.innerHTML = originalHtml;
            }, 1000);
        };

        modalDownloadBtn.onclick = triggerCurrentDownload;
        modalImg.onclick = triggerCurrentDownload;
        
        const loadRelated = () => {
            const miniGallery = document.getElementById('miniGallery');
            modalMoreBtn.innerHTML = '⏳ Searching...';
            
            // Re-using common logic for related fetching
            fetchRelatedImages(finalSuggestQuery, miniGallery, (count) => {
                if (count > 0) {
                    modalMoreBtn.innerHTML = '🔄 Refresh Suggestions';
                    miniGalleryContainer.style.display = 'block';
                } else {
                    modalMoreBtn.innerHTML = '⚠️ No More Found';
                }
            });
        };
        
        loadRelated();
        modalMoreBtn.onclick = loadRelated;
    };

    /**
     * Shared logic for fetching related images from Wikimedia
     */
    const fetchRelatedImages = (query, container, callback) => {
        const wpUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=pageimages&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=20&pithumbsize=500&origin=*`;
        
        fetch(wpUrl)
            .then(res => res.json())
            .then(data => {
                container.innerHTML = '';
                const ObjectPages = data.query ? Object.values(data.query.pages) : [];
                let validImages = ObjectPages.filter(p => p.thumbnail && p.thumbnail.source);
                
                if (validImages.length > 0) {
                    validImages.slice(0, 6).forEach(imgData => {
                        const thumbUrl = imgData.thumbnail.source;
                        const miniImg = document.createElement('img');
                        miniImg.src = thumbUrl;
                        miniImg.className = 'mini-thumb'; 
                        miniImg.onclick = (e) => {
                            e.stopPropagation();
                            openDetailsModal(thumbUrl, query.split(' ')[0], Math.floor(Math.random() * 999));
                        };
                        container.appendChild(miniImg);
                    });
                    if (callback) callback(validImages.length);
                } else {
                    if (callback) callback(0);
                }
            })
            .catch(err => {
                console.error('Related fetch error:', err);
                if (callback) callback(-1);
            });
    };

    // Helper to create an image card
    const addImageCard = (url, keywordStr, index) => {
        const card = document.createElement('div');
        card.className = 'image-card';
        
        // Loader for while the image is generating
        const loader = document.createElement('div');
        loader.textContent = '⏳';
        loader.style.position = 'absolute';
        loader.style.top = '50%';
        loader.style.left = '50%';
        loader.style.transform = 'translate(-50%, -50%)';
        loader.style.fontSize = '2rem';
        loader.style.color = 'var(--accent-secondary)';
        
        const img = document.createElement('img');
        img.src = url;
        img.alt = 'Gallery Image';
        img.loading = 'lazy'; // Performance boost: load only visible images first
        img.style.opacity = '0'; // Hide until fully loaded over network
        
        img.onload = () => {
             if (loader.parentNode) loader.remove();
             img.style.opacity = '1';
        };
        
        img.onerror = () => {
             loader.textContent = '⚠️ Error Loading Image';
             loader.style.fontSize = '1rem';
             loader.style.color = 'var(--accent-primary)';
        };
        
        const icon = document.createElement('div');
        icon.className = 'download-icon';
        icon.innerHTML = '⬇️';
        
        card.appendChild(loader);
        card.appendChild(img);
        card.appendChild(icon);
        
        // click to open details modal
        card.addEventListener('click', () => {
             openDetailsModal(url, keywordStr, index);
        });
        
        // Click the download icon directly to fast-download
        icon.addEventListener('click', (e) => {
             e.stopPropagation();
             downloadImage(url);
        });
        
        imageGallery.appendChild(card);
    };

    const searchResultsInfo = document.getElementById('searchResultsInfo');

    // Perform the Search
    const performSearch = () => {
        const categoryVal = categorySelect.value;
        const keyword = searchInput.value.trim();
        
        // Update tags dynamically to show "searching related changes"
        updateTagModules(keyword, categoryVal);
        
        let displayTexts = [];
        if (keyword) displayTexts.push(`"${keyword}"`);
        if (categoryVal) {
            const catText = categorySelect.options[categorySelect.selectedIndex].text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[^a-zA-Z\s]/g, '').trim(); 
            displayTexts.push(`in ${catText}`);
        }
        const displayTerm = displayTexts.length > 0 ? displayTexts.join(' ') : 'Trending';
        
        // Log the search
        logActivity('search', displayTerm);

        const startTime = performance.now();
        
        // Clear gallery and show loading
        // Immediate clearing for snappier feel
        imageGallery.innerHTML = ''; 
        if (searchResultsInfo) searchResultsInfo.style.display = 'none';
        
        let searchStr = keyword || categoryVal || 'landscape';
            let neatName = searchStr;
            
            // Switch to a professional Wikimedia Commons photo engine to get 100% REAL accurate stock photos
            // Fetch up to 50 results so we can shuffle them to discover MORE images consistently!
            const wpUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=pageimages&generator=search&gsrsearch=${encodeURIComponent(searchStr)}&gsrnamespace=6&gsrlimit=50&pithumbsize=500&origin=*`;
            
            fetch(wpUrl)
                .then(res => res.json())
                .then(data => {
                    if(!data.query || !data.query.pages) {
                        imageGallery.innerHTML = '<div class="placeholder-text">❌ No exact images found. Please try another keyword!</div>';
                        return;
                    }
                    
                    const pages = Object.values(data.query.pages);
                    // Relaxed Match: Removing strict title keyword inclusion check to handle typos and API relevance correctly
                    let validImages = pages.filter(p => p.thumbnail && p.thumbnail.source);
                    
                    if(validImages.length === 0) {
                        imageGallery.innerHTML = '<div class="placeholder-text">❌ No images found. Please try a simpler keyword!</div>';
                        return;
                    }
                    
                    // Use exact relevance sorting from the API to show exactly correct images
                    
                    // Display up to 6 completely correct image matches instantly!
                    // Display more images for a richer experience (up to 12)
                    let displayCount = Math.min(validImages.length, 12);
                    for(let i = 0; i < displayCount; i++) {
                        const url = validImages[i].thumbnail.source;
                        addImageCard(url, neatName, i+1);
                    }
                    
                    
                    if (searchResultsInfo) {
                        const endTime = performance.now();
                        const timeTaken = ((endTime - startTime) / 1000).toFixed(2);
                        searchResultsInfo.textContent = `Showing ${displayCount}`;
                        searchResultsInfo.style.display = 'block';
                    }
                })
                .catch(err => {
                    imageGallery.innerHTML = '<div class="placeholder-text">⚠️ Network Connection Error.</div>';
        });
    };

    // Generate new images on button click
    searchBtn.addEventListener('click', performSearch);
    
    // Generate new images on Enter key press
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            performSearch();
        }
    });

    // Home Page Navigation and default feed logic
    const homeNavBtn = document.getElementById('homeNavBtn');
    if (homeNavBtn) {
        homeNavBtn.addEventListener('click', (e) => {
            e.preventDefault();
            searchInput.value = '';
            categorySelect.value = '';
            performSearch();
        });
    }

    // Always ensure the search area is visible
    const topSection = document.getElementById('topSection');
    if (topSection) topSection.style.display = 'block';

    const refineSearchBtn = document.getElementById('refineSearchBtn');
    if (refineSearchBtn) refineSearchBtn.style.display = 'none';

    // Automatically load feed on Home Page startup
    setTimeout(() => {
        if(!imageGallery.querySelector('.image-card')) {
            performSearch();
        }
    }, 300);

    // Utility to parse/fix copy-pasted URLs
    const parseUserUrl = (rawUrl) => {
        let url = rawUrl.trim();
        url = url.replace(/^['"]+|['"]+$/g, ''); // strip rogue quotes
        if (url.startsWith('//')) {
            url = 'https:' + url;
        } else if (!/^https?:\/\//i.test(url)) {
            if (url.startsWith('/')) url = url.substring(1);
            url = 'https://' + url;
        }
        return url;
    };

    // Load custom image from URL
    loadBtn.addEventListener('click', () => {
        const rawUrl = imgUrlInput.value.trim();
        if (rawUrl) {
            const finalUrl = parseUserUrl(rawUrl);
            
            // Route through python proxy to completely bypass frontend strict CORS errors on 3rd party loaded images!
            const proxiedUrl = `${window.location.origin}/download?url=${encodeURIComponent(finalUrl)}&ext=jpg&inline=1`;
            
            // Clear existing gallery so ONLY the new custom image shows!
            imageGallery.innerHTML = '';
            
            // Also hide the search results text if it's visible
            if (searchResultsInfo) searchResultsInfo.style.display = 'none';
            
            addImageCard(proxiedUrl, "Custom Load", 1);
            
            // Extract keyword for related images from URL
            const urlParts = finalUrl.split('/');
            const fileName = urlParts[urlParts.length - 1].split('.')[0];
            
            // Smarter keyword parsing: Filter out common words like pexels, photo, and raw numbers/IDs
            const noise = ['pexels', 'photo', 'image', 'stock', 'thumbnail', 'jpg', 'jpeg', 'png', 'pixabay', 'unsplash'];
            let cleanKeyword = decodeURIComponent(fileName)
                .replace(/[-_]/g, ' ')
                .split(' ')
                .filter(word => word.length > 2 && !noise.includes(word.toLowerCase()) && isNaN(word))
                .join(' ')
                .slice(0, 40);
            
            // If the URL is too generic (like just numbers), fallback to the current search input or category
            if (cleanKeyword.length < 3) {
                cleanKeyword = searchInput.value.trim() || categorySelect.value || 'nature';
            }
            
            if (cleanKeyword) {
                fetchRelatedImages(cleanKeyword, null, (count) => {
                    // This was previously manually adding cards, but we can reuse fetchRelatedImages
                    // and just override the logic to add cards instead of mini-thumbs if we want.
                    // For now, let's keep it simple and just fetch cards properly.
                    const wpUrl = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=pageimages&generator=search&gsrsearch=${encodeURIComponent(cleanKeyword)}&gsrnamespace=6&gsrlimit=10&pithumbsize=500&origin=*`;
                    
                    fetch(wpUrl).then(res => res.json()).then(data => {
                        if(data.query && data.query.pages) {
                            const pages = Object.values(data.query.pages);
                            const results = pages.filter(p => p.thumbnail && p.thumbnail.source);
                            
                            if (results.length > 0) {
                                if (searchResultsInfo) {
                                    searchResultsInfo.textContent = `Showing ${results.length + 1}`;
                                    searchResultsInfo.style.display = 'block';
                                }
                                results.slice(0, 6).forEach((p, i) => {
                                    addImageCard(p.thumbnail.source, cleanKeyword, i + 2);
                                });
                            }
                        }
                    });
                });
            }
            
            imgUrlInput.value = '';
        } else {
            alert('Please enter a valid image URL first.');
        }
    });

    const downloadBtn = document.getElementById('downloadBtn');
    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            const rawUrl = imgUrlInput.value.trim();
            if (rawUrl) {
                const finalUrl = parseUserUrl(rawUrl);
                // Main URL download takes default selected format if applicable, or jpg
                const ext = document.getElementById('modalFormatSelect') ? document.getElementById('modalFormatSelect').value : 'jpg';
                downloadImage(finalUrl, ext);
            } else {
                showToast('Please enter an image URL to download.', 'error');
            }
        });
    }

    // Logs Modal Logic
    const viewLogsBtn = document.getElementById('historyBtn'); // History button now triggers the activity logs!
    const logsModal = document.getElementById('logsModal');
    const closeLogsBtn = document.getElementById('closeLogsBtn');
    const logsContainer = document.getElementById('logsContainer');
    const clearLogsBtn = document.getElementById('clearLogsBtn');
    
    const confirmModal = document.getElementById('confirmModal');
    const confirmClearBtn = document.getElementById('confirmClearBtn');
    const cancelClearBtn = document.getElementById('cancelClearBtn');

    if (clearLogsBtn) {
        clearLogsBtn.addEventListener('click', () => {
            if (confirmModal) confirmModal.classList.add('active');
        });
    }

    if (cancelClearBtn) {
        cancelClearBtn.addEventListener('click', () => {
            if (confirmModal) confirmModal.classList.remove('active');
        });
    }

    if (confirmClearBtn) {
        confirmClearBtn.addEventListener('click', () => {
            confirmClearBtn.innerHTML = '⏳ Clearing...';
            fetch('/api/logs', { method: 'DELETE' })
                .then(res => res.json())
                .then(data => {
                    if(data.status === 'success') {
                        fetchLogs();
                        if (confirmModal) confirmModal.classList.remove('active');
                        setTimeout(() => confirmClearBtn.innerHTML = 'Yes, Clear It', 300);
                    }
                    else {
                        confirmClearBtn.innerHTML = '⚠️ Error';
                        showToast('Could not clear logs: ' + data.error, 'error');
                    }
                })
                .catch(() => {
                    confirmClearBtn.innerHTML = '⚠️ Protocol Error';
                });
        });
    }

    const closeModal = () => {
        modal.classList.remove('active');
        logsModal.classList.remove('active');
        if (confirmModal) confirmModal.classList.remove('active');
        document.body.style.overflow = ''; // Restore scrolling
    };

    closeBtn.onclick = closeModal;
    if (closeLogsBtn) closeLogsBtn.onclick = closeModal;
    
    window.onclick = (e) => {
        if (e.target === modal || e.target === logsModal || e.target === confirmModal) closeModal();
    };

    if (viewLogsBtn) {
        viewLogsBtn.onclick = () => {
            logsModal.classList.add('active');
            fetchLogs();
        };
    }

    const fetchLogs = () => {
        logsContainer.innerHTML = 'Loading...';
        fetch('/api/logs')
            .then(res => res.json())
            .then(data => {
                if (data.error) {
                    logsContainer.innerHTML = `<div style="color: var(--accent-primary);">Error: ${data.error}</div>`;
                    return;
                }
                if (data.length === 0) {
                    logsContainer.innerHTML = '<div class="placeholder-text">No activity logs found yet.</div>';
                    return;
                }
                
                let html = '<table class="history-table">';
                html += '<thead><tr><th>Time</th><th>Action</th><th>Details</th><th style="text-align: center;">Manage</th></tr></thead><tbody>';
                
                data.forEach(log => {
                    const isUrl = log.details.startsWith('http');
                    const preview = isUrl ? `<img src="${log.details}" class="history-preview-img">` : '';
                    const detailText = isUrl ? `${preview}<a href="${log.details}" target="_blank" style="color: var(--accent-secondary); text-decoration: none;">View Original</a>` : log.details;
                    
                    let actionColor = 'var(--text-sub)';
                    if (log.action_type === 'search') actionColor = 'var(--accent-secondary)';
                    if (log.action_type === 'download') actionColor = 'var(--accent-primary)';
                    
                    html += `<tr class="history-row">
                        <td class="history-cell">${new Date(log.created_at + 'Z').toLocaleString()}</td>
                        <td class="history-cell" style="color: ${actionColor}; font-weight: bold;">${log.action_type.toUpperCase()}</td>
                        <td class="history-cell">${detailText}</td>
                        <td class="history-cell" style="text-align: center;">
                            <button onclick="window.deleteLogEntry(${log.id})" class="delete-log-btn" title="Delete record">🗑️</button>
                        </td>
                    </tr>`;
                });
                html += '</tbody></table>';
                logsContainer.innerHTML = html;
            })
            .catch(e => {
                logsContainer.innerHTML = 'Error loading logs.';
            });
    };

    // Global function for individual deletion
    window.deleteLogEntry = (id) => {
        // Individual deletion 
        fetch(`/api/logs?id=${id}`, { method: 'DELETE' })
            .then(res => res.json())
            .then(data => {
                if(data.status === 'success') {
                    showToast('Log entry deleted.', 'info');
                    fetchLogs();
                }
                else {
                    showToast('Error deleting log: ' + data.error, 'error');
                }
            })
            .catch(err => {
                console.error('Delete error:', err);
                showToast('Connection error while deleting log.', 'error');
            });
    };
});
