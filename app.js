// ===== Flashcard App =====

// Notion Webhook URL
const NOTION_WEBHOOK_URL = 'https://hook.eu1.make.com/d1tlmkyavbr6di3d8dm8ht6r388oii6l';

// Demo vocabulary data
const DEMO_DATA = [
    { "Französisch": "bonjour", "Deutsch": "Guten Tag" },
    { "Französisch": "merci", "Deutsch": "Danke" },
    { "Französisch": "s'il vous plaît", "Deutsch": "Bitte" },
    { "Französisch": "au revoir", "Deutsch": "Auf Wiedersehen" },
    { "Französisch": "oui", "Deutsch": "Ja" },
    { "Französisch": "non", "Deutsch": "Nein" },
    { "Französisch": "je t'aime", "Deutsch": "Ich liebe dich" },
    { "Französisch": "comment ça va", "Deutsch": "Wie geht es dir" },
    { "Französisch": "très bien", "Deutsch": "Sehr gut" },
    { "Französisch": "excusez-moi", "Deutsch": "Entschuldigung" }
];

// App State
let state = {
    vocabulary: [],
    currentIndex: 0,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    reviewQueue: [], // Cards to review again (spaced repetition)
    isFlipped: false
};

// DOM Elements
const elements = {
    setupScreen: document.getElementById('setup-screen'),
    flashcardScreen: document.getElementById('flashcard-screen'),
    completeScreen: document.getElementById('complete-screen'),
    jsonInput: document.getElementById('json-input'),
    demoBtn: document.getElementById('demo-btn'),
    loadBtn: document.getElementById('load-btn'),
    notionBtn: document.getElementById('notion-btn'),
    flashcard: document.getElementById('flashcard'),
    frontText: document.getElementById('front-text'),
    backText: document.getElementById('back-text'),
    wrongBtn: document.getElementById('wrong-btn'),
    skipBtn: document.getElementById('skip-btn'),
    correctBtn: document.getElementById('correct-btn'),
    restartBtn: document.getElementById('restart-btn'),
    progressStat: document.getElementById('progress-stat'),
    streakStat: document.getElementById('streak-stat'),
    progressFill: document.getElementById('progress-fill'),
    correctCountEl: document.getElementById('correct-count'),
    wrongCountEl: document.getElementById('wrong-count'),
    accuracyEl: document.getElementById('accuracy')
};

// ===== Initialize App =====
function init() {
    // Load saved progress if exists
    loadProgress();

    // Event Listeners
    elements.notionBtn.addEventListener('click', loadFromNotion);
    elements.demoBtn.addEventListener('click', loadDemoData);
    elements.loadBtn.addEventListener('click', loadCustomData);
    elements.flashcard.addEventListener('click', flipCard);
    elements.wrongBtn.addEventListener('click', handleWrong);
    elements.skipBtn.addEventListener('click', handleSkip);
    elements.correctBtn.addEventListener('click', handleCorrect);
    elements.restartBtn.addEventListener('click', restart);

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyboard);
}

// ===== Data Loading =====
async function loadFromNotion() {
    elements.notionBtn.textContent = '⏳ Laden...';
    elements.notionBtn.disabled = true;

    try {
        const response = await fetch(NOTION_WEBHOOK_URL);
        let data = await response.json();

        // If response is a single object, wrap in array
        if (!Array.isArray(data)) {
            data = [data];
        }

        if (data.length === 0) {
            throw new Error('Keine Vokabeln gefunden');
        }

        // Transform Notion data to our format
        const vocabulary = data.map(item => {
            let french = '';
            let german = '';

            // Method 1: Check properties_value (simplified format from Make.com)
            if (item.properties_value) {
                // French is in title array
                if (item.properties_value['Französisch']) {
                    const frVal = item.properties_value['Französisch'];
                    if (Array.isArray(frVal) && frVal[0]) {
                        french = frVal[0].plain_text || frVal[0].text?.content || '';
                    } else if (typeof frVal === 'string') {
                        french = frVal;
                    }
                }
                // German is in rich_text array
                if (item.properties_value['Deutsch']) {
                    const deVal = item.properties_value['Deutsch'];
                    if (Array.isArray(deVal) && deVal[0]) {
                        german = deVal[0].plain_text || deVal[0].text?.content || '';
                    } else if (typeof deVal === 'string') {
                        german = deVal;
                    }
                }
            }

            // Method 2: Check properties array with label field
            if ((!french || !german) && Array.isArray(item.properties)) {
                item.properties.forEach(prop => {
                    if (prop.label === 'Französisch' && prop.title && prop.title[0]) {
                        french = prop.title[0].plain_text || '';
                    }
                    if (prop.label === 'Deutsch' && prop.rich_text && prop.rich_text[0]) {
                        german = prop.rich_text[0].plain_text || '';
                    }
                });
            }

            // Method 3: Check properties object (standard Notion API format)
            if ((!french || !german) && item.properties && !Array.isArray(item.properties)) {
                if (item.properties['Französisch']?.title?.[0]) {
                    french = item.properties['Französisch'].title[0].plain_text || '';
                }
                if (item.properties['Deutsch']?.rich_text?.[0]) {
                    german = item.properties['Deutsch'].rich_text[0].plain_text || '';
                }
            }

            // Method 4: Direct properties (simple JSON format)
            if (!french && item['Französisch']) {
                french = typeof item['Französisch'] === 'string' ? item['Französisch'] : '';
            }
            if (!german && item['Deutsch']) {
                german = typeof item['Deutsch'] === 'string' ? item['Deutsch'] : '';
            }

            return { 'Französisch': french, 'Deutsch': german };
        }).filter(item => item['Französisch'] && item['Deutsch']);

        if (vocabulary.length === 0) {
            throw new Error('Keine gültigen Vokabeln gefunden. Bitte prüfe das Webhook-Format.');
        }

        state.vocabulary = shuffleArray(vocabulary);
        startSession();

    } catch (error) {
        alert('Fehler beim Laden aus Notion: ' + error.message);
        elements.notionBtn.textContent = '🔄 Von Notion laden';
        elements.notionBtn.disabled = false;
    }
}

function loadDemoData() {
    state.vocabulary = shuffleArray([...DEMO_DATA]);
    startSession();
}

function loadCustomData() {
    const input = elements.jsonInput.value.trim();

    if (!input) {
        alert('Bitte füge deine Vokabeln als JSON ein oder nutze die Demo-Daten.');
        return;
    }

    try {
        const data = JSON.parse(input);

        if (!Array.isArray(data) || data.length === 0) {
            throw new Error('Ungültiges Format');
        }

        // Validate structure
        const isValid = data.every(item =>
            item.hasOwnProperty('Französisch') && item.hasOwnProperty('Deutsch')
        );

        if (!isValid) {
            throw new Error('Jeder Eintrag muss "Französisch" und "Deutsch" enthalten.');
        }

        state.vocabulary = shuffleArray([...data]);
        startSession();

    } catch (error) {
        alert('Fehler beim Laden: ' + error.message);
    }
}

// ===== Session Management =====
function startSession() {
    state.currentIndex = 0;
    state.correctCount = 0;
    state.wrongCount = 0;
    state.reviewQueue = [];
    state.isFlipped = false;

    showScreen('flashcard');
    showCard();
    updateStats();
}

function showCard() {
    if (state.currentIndex >= state.vocabulary.length) {
        // Check if there are cards to review
        if (state.reviewQueue.length > 0) {
            state.vocabulary = shuffleArray([...state.reviewQueue]);
            state.reviewQueue = [];
            state.currentIndex = 0;
        } else {
            endSession();
            return;
        }
    }

    const card = state.vocabulary[state.currentIndex];
    elements.frontText.textContent = card['Französisch'];
    elements.backText.textContent = card['Deutsch'];

    // Reset flip state
    state.isFlipped = false;
    elements.flashcard.classList.remove('flipped');

    updateProgress();
}

function flipCard() {
    state.isFlipped = !state.isFlipped;
    elements.flashcard.classList.toggle('flipped');
}

function handleCorrect() {
    state.correctCount++;
    state.streak++;

    // Visual feedback
    elements.flashcard.classList.add('pulse');
    setTimeout(() => elements.flashcard.classList.remove('pulse'), 300);

    nextCard();
}

function handleWrong() {
    state.wrongCount++;
    state.streak = 0;

    // Add to review queue (spaced repetition)
    const currentCard = state.vocabulary[state.currentIndex];
    state.reviewQueue.push(currentCard);

    // Visual feedback
    elements.flashcard.classList.add('shake');
    setTimeout(() => elements.flashcard.classList.remove('shake'), 300);

    nextCard();
}

function handleSkip() {
    // Move to end of current deck
    const currentCard = state.vocabulary[state.currentIndex];
    state.vocabulary.push(currentCard);

    nextCard();
}

function nextCard() {
    state.currentIndex++;
    updateStats();

    // Small delay for animation
    setTimeout(() => {
        showCard();
    }, 300);
}

function endSession() {
    saveProgress();

    // Update complete screen stats
    elements.correctCountEl.textContent = state.correctCount;
    elements.wrongCountEl.textContent = state.wrongCount;

    const total = state.correctCount + state.wrongCount;
    const accuracy = total > 0 ? Math.round((state.correctCount / total) * 100) : 0;
    elements.accuracyEl.textContent = accuracy + '%';

    showScreen('complete');
}

function restart() {
    state.vocabulary = shuffleArray([...state.vocabulary, ...state.reviewQueue]);
    startSession();
}

// ===== UI Updates =====
function showScreen(screenName) {
    elements.setupScreen.classList.add('hidden');
    elements.flashcardScreen.classList.add('hidden');
    elements.completeScreen.classList.add('hidden');

    switch (screenName) {
        case 'setup':
            elements.setupScreen.classList.remove('hidden');
            break;
        case 'flashcard':
            elements.flashcardScreen.classList.remove('hidden');
            break;
        case 'complete':
            elements.completeScreen.classList.remove('hidden');
            break;
    }
}

function updateStats() {
    const total = state.vocabulary.length + state.reviewQueue.length;
    const current = state.currentIndex + 1;
    elements.progressStat.textContent = `${Math.min(current, state.vocabulary.length)} / ${total}`;
    elements.streakStat.textContent = `🔥 ${state.streak}`;
}

function updateProgress() {
    const total = state.vocabulary.length;
    const progress = (state.currentIndex / total) * 100;
    elements.progressFill.style.width = `${progress}%`;
}

// ===== Keyboard Navigation =====
function handleKeyboard(event) {
    if (elements.flashcardScreen.classList.contains('hidden')) return;

    switch (event.key) {
        case ' ':
        case 'Enter':
            event.preventDefault();
            flipCard();
            break;
        case 'ArrowLeft':
        case '1':
            handleWrong();
            break;
        case 'ArrowRight':
        case '3':
            handleCorrect();
            break;
        case 'ArrowDown':
        case '2':
            handleSkip();
            break;
    }
}

// ===== Local Storage =====
function saveProgress() {
    const progress = {
        streak: state.streak,
        totalCorrect: (parseInt(localStorage.getItem('totalCorrect')) || 0) + state.correctCount,
        lastSession: new Date().toISOString()
    };

    localStorage.setItem('flashcardProgress', JSON.stringify(progress));
    localStorage.setItem('totalCorrect', progress.totalCorrect);
}

function loadProgress() {
    const saved = localStorage.getItem('flashcardProgress');
    if (saved) {
        const progress = JSON.parse(saved);
        state.streak = progress.streak || 0;
    }
}

// ===== Utilities =====
function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// ===== Start App =====
init();
