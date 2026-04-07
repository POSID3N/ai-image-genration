// State & Constants
let hfApiKey = localStorage.getItem('hf_api_key') || '';
let hfChatHistory = [];
const HF_MODEL = 'openai/gpt-oss-120b';
const HF_API_BASE = 'https://router.huggingface.co/v1/chat/completions';
const FLUX_MODEL = 'black-forest-labs/FLUX.1-schnell';
const FLUX_API_URL = `https://router.huggingface.co/hf-inference/models/${FLUX_MODEL}`;

// Setup on page load
document.addEventListener('DOMContentLoaded', () => {
    // Populate API Key if exists
    if (hfApiKey) {
        document.getElementById('hf-api-key').value = hfApiKey;
    }

    // Configure marked.js
    if (window.marked) {
        marked.setOptions({
            breaks: true,
            gfm: true
        });
    }

    // Sidebar navigation logic
    const navItems = document.querySelectorAll('.nav-item');
    const views = document.querySelectorAll('.view-container');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            // Remove active from all
            navItems.forEach(nav => nav.classList.remove('active'));
            views.forEach(view => {
                view.classList.remove('active');
                view.classList.add('hidden');
            });

            // Set active
            item.classList.add('active');
            const targetView = document.getElementById(item.getAttribute('data-target'));
            if (targetView) {
                targetView.classList.remove('hidden');
                targetView.classList.add('active');
            }
        });
    });

    // HF Key save logic
    document.getElementById('save-hf-key').addEventListener('click', () => {
        const keyVal = document.getElementById('hf-api-key').value.trim();
        if (keyVal) {
            hfApiKey = keyVal;
            localStorage.setItem('hf_api_key', keyVal);
            showNotification('API Key saved successfully!', 'success');
        } else {
            showNotification('Please enter a valid API key.', 'error');
        }
    });

    // GPT-OSS-120B Chat Logic
    const chatInput = document.getElementById('hf-user-input');
    const sendBtn = document.getElementById('hf-send-btn');
    const clearChatBtn = document.getElementById('clear-hf-chat');

    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendHfMessage();
        }
    });

    chatInput.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = (chatInput.scrollHeight) + 'px';
    });

    sendBtn.addEventListener('click', sendHfMessage);

    clearChatBtn.addEventListener('click', () => {
        hfChatHistory = [];
        const messagesDiv = document.getElementById('hf-messages');
        messagesDiv.innerHTML = '';
        
        // Append clear message
        const replyDiv = document.createElement('div');
        replyDiv.className = 'message assistant';
        replyDiv.innerHTML = `<div class="message-content">🗑️ Chat cleared!</div>`;
        messagesDiv.appendChild(replyDiv);
    });

    // FLUX Image logic
    const imgPrompt = document.getElementById('img-prompt');
    const imgGenerateBtn = document.getElementById('img-generate-btn');

    imgGenerateBtn.addEventListener('click', generateImage);
    imgPrompt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            generateImage();
        }
    });
});

async function sendHfMessage() {
    const chatInput = document.getElementById('hf-user-input');
    const text = chatInput.value.trim();
    if (!text) return;
    
    if (!hfApiKey) {
        showNotification('Please enter your HF API token in the sidebar.', 'error');
        return;
    }

    const messagesDiv = document.getElementById('hf-messages');

    // Append user bubble
    const userDiv = document.createElement('div');
    userDiv.className = 'message user';
    userDiv.innerHTML = `<div class="message-content">${escapeHTML(text)}</div>`;
    messagesDiv.appendChild(userDiv);

    // Clear input & reset height
    chatInput.value = '';
    chatInput.style.height = 'auto';

    // Push to history
    hfChatHistory.push({ role: 'user', content: text });

    // Show loading
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message assistant typing-indicator';
    loadingDiv.innerHTML = `<div class="message-content typing"><span></span><span></span><span></span></div>`;
    messagesDiv.appendChild(loadingDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;

    try {
        const reply = await callHfApi(hfChatHistory);
        if (messagesDiv.contains(loadingDiv)) {
            messagesDiv.removeChild(loadingDiv);
        }
        
        // Append assistant response
        const asstDiv = document.createElement('div');
        asstDiv.className = 'message assistant';
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.innerHTML = window.marked ? marked.parse(reply) : escapeHTML(reply);
        asstDiv.appendChild(contentDiv);
        messagesDiv.appendChild(asstDiv);
        
        // Syntax highlighting
        if (window.Prism) {
            asstDiv.querySelectorAll('pre code').forEach((block) => {
                Prism.highlightElement(block);
            });
        }

        hfChatHistory.push({ role: 'assistant', content: reply });
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    } catch (err) {
        if (messagesDiv.contains(loadingDiv)) {
            messagesDiv.removeChild(loadingDiv);
        }
        showNotification(err.message || 'Failed to send message', 'error');
        hfChatHistory.pop(); // Remove the user message
    }
}

async function callHfApi(history) {
    const bodyObj = {
        model: HF_MODEL,
        messages: [{ role: 'system', content: 'You are a helpful AI assistant running on Hugging Face.' }, ...history],
        max_tokens: 2048,
        temperature: 0.7,
        stream: false
    };

    const res = await fetch(HF_API_BASE, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${hfApiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(bodyObj)
    });

    if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP Error ${res.status}`);
    }

    const data = await res.json();
    return data.choices[0].message.content;
}

async function generateImage() {
    const promptInput = document.getElementById('img-prompt');
    const prompt = promptInput.value.trim();
    const steps = document.getElementById('img-steps').value;
    const seed = document.getElementById('img-seed').value;

    if (!prompt) {
        showNotification('Please enter an image description.', 'error');
        return;
    }

    if (!hfApiKey) {
        showNotification('Please enter your HF API token in the sidebar.', 'error');
        return;
    }

    const imgGenerateBtn = document.getElementById('img-generate-btn');
    const originalBtnHTML = imgGenerateBtn.innerHTML;

    // Loading state
    imgGenerateBtn.disabled = true;
    imgGenerateBtn.innerHTML = '<div class="btn-spinner"></div> Generating...';

    const outputContainer = document.getElementById('img-output');
    const imgActions = document.getElementById('img-actions');
    
    imgActions.classList.add('hidden');
    outputContainer.className = 'img-output-placeholder';
    outputContainer.innerHTML = `
        <div class="flux-loader">
            <div class="flux-bar"></div>
            <div class="flux-bar"></div>
            <div class="flux-bar"></div>
            <div class="flux-bar"></div>
        </div>
    `;

    try {
        const bodyObj = {
            inputs: prompt,
            parameters: {
                num_inference_steps: parseInt(steps)
            }
        };

        if (seed) {
            bodyObj.parameters.seed = parseInt(seed);
        }

        const res = await fetch(FLUX_API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${hfApiKey}`,
                'Content-Type': 'application/json',
                'Accept': 'image/png'
            },
            body: JSON.stringify(bodyObj)
        });

        if (!res.ok) {
            const errorData = await res.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP Error ${res.status}: Failed to generate image.`);
        }

        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);

        outputContainer.className = 'img-output-result';
        outputContainer.innerHTML = `<img src="${objectUrl}" class="generated-image" alt="Generated by FLUX">`;

        const downloadLink = document.getElementById('img-download');
        downloadLink.href = objectUrl;
        downloadLink.download = `flux-${Date.now()}.png`;
        imgActions.classList.remove('hidden');

        showNotification('Image generated! 🎨', 'success');

    } catch (err) {
        outputContainer.className = 'img-output-placeholder';
        outputContainer.innerHTML = `
            <div class="placeholder-content" style="color: #ef4444;">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom: 1rem;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                <p>${escapeHTML(err.message)}</p>
            </div>
        `;
        showNotification('Error generating image', 'error');
    } finally {
        imgGenerateBtn.disabled = false;
        imgGenerateBtn.innerHTML = originalBtnHTML;
    }
}

function showNotification(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('fade-out');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }, 3000);
}

function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}
