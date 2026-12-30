document.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('turtle-canvas');
    const overlayCanvas = document.getElementById('turtle-overlay');
    const runBtn = document.getElementById('run-btn');
    const saveBtn = document.getElementById('save-btn');
    const resetBtn = document.getElementById('reset-btn');
    const editor = document.getElementById('logo-editor');
    const programSelect = document.getElementById('program-select');
    const statusDisplay = document.getElementById('status-display');
    const output = document.getElementById('output');
    const turtleOpts = document.querySelectorAll('.turtle-opt');
    const helpBtn = document.getElementById('help-btn');
    const helpModal = document.getElementById('help-modal');
    const closeModal = document.querySelector('.close-modal');
    const sampleCards = document.querySelectorAll('.sample-card');
    const saveModal = document.getElementById('save-modal');
    const closeSaveModal = document.getElementById('close-save-modal');
    const projectNameInput = document.getElementById('project-name-input');
    const confirmSaveBtn = document.getElementById('confirm-save-btn');

    // Set canvas size
    function resizeCanvas() {
        const rect = canvas.parentElement.getBoundingClientRect();
        [canvas, overlayCanvas].forEach(c => {
            c.width = rect.width;
            c.height = rect.height;
        });
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const turtle = new Turtle(canvas, overlayCanvas);
    const interpreter = new Interpreter(turtle, text => showOutput(text));

    // PRINT results and error messages appear in the output box
    function showOutput(text, isError = false) {
        const line = document.createElement('div');
        line.textContent = text;
        if (isError) line.className = 'output-error';
        output.appendChild(line);
        output.classList.remove('hidden');
        output.scrollTop = output.scrollHeight;
    }

    function clearOutput() {
        output.textContent = '';
        output.classList.add('hidden');
    }

    async function runProgram(code, startMessage, finishMessage) {
        clearOutput();
        statusDisplay.textContent = startMessage;
        runBtn.disabled = true;
        try {
            await interpreter.run(code);
            statusDisplay.textContent = finishMessage;
        } catch (err) {
            if (err instanceof LogoError) {
                showOutput(err.message, true);
            } else {
                console.error(err);
                showOutput('Something went wrong.', true);
            }
            statusDisplay.textContent = 'Oops! Check the message.';
        } finally {
            runBtn.disabled = false;
        }
    }

    // Help Modal Logic
    helpBtn.addEventListener('click', () => {
        helpModal.style.display = 'block';
    });

    closeModal.addEventListener('click', () => {
        helpModal.style.display = 'none';
    });


    // Sample Cards Logic
    sampleCards.forEach(card => {
        card.addEventListener('click', async () => {
            const code = card.getAttribute('data-code').replace(/\\n/g, '\n');

            // 1. Close modal
            helpModal.style.display = 'none';

            // 2. Clear canvas and reset turtle
            turtle.reset();

            // 3. Update editor
            // Leave the open project, so editing the sample can't overwrite it
            selectProject('default');
            loadIntoEditor(code);

            // 4. Auto-run
            const title = card.querySelector('h4').textContent;
            await runProgram(code, `Inspiring ${title} is starting!`, `${title} finished!`);
        });
    });

    // Sprite Selection

    // Sprite Selection
    turtleOpts.forEach(opt => {
        opt.addEventListener('click', () => {
            turtleOpts.forEach(o => o.classList.remove('active'));
            opt.classList.add('active');
            turtle.setSprite(opt);
        });
    });

    // Default sprite
    turtle.setSprite(document.querySelector('.turtle-opt.active'));

    // Initial state
    turtle.reset();

    // Auto-save: typing saves to the open project, or to a draft when the
    // project has no name yet ("New Project").
    let isLoading = false;

    function getProjects() {
        return JSON.parse(localStorage.getItem('logo_projects') || '{}');
    }

    function saveProject(name, code) {
        const saved = getProjects();
        saved[name] = code;
        localStorage.setItem('logo_projects', JSON.stringify(saved));
    }

    // Remembers which project is open, so a refresh brings it back
    function selectProject(name) {
        programSelect.value = name;
        localStorage.setItem('logo_current', name);
    }

    // Puts code in the editor without auto-saving it
    function loadIntoEditor(code) {
        isLoading = true;
        editor.value = code;
        editor.dispatchEvent(new Event('input')); // Update highlighting
        isLoading = false;
    }

    editor.addEventListener('input', () => {
        if (isLoading) return;
        const name = programSelect.value;
        if (name === 'default') {
            localStorage.setItem('logo_draft', editor.value);
        } else {
            saveProject(name, editor.value);
        }
        // Don't cover up the status of a running program
        if (!runBtn.disabled) {
            statusDisplay.textContent = name === 'default' ? 'Auto-saved!' : `Auto-saved "${name}"!`;
        }
    });

    // Load saved programs from localStorage
    function loadSavedPrograms() {
        const saved = getProjects();
        programSelect.innerHTML = '<option value="default">New Project</option>';
        for (const name in saved) {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            programSelect.appendChild(option);
        }
    }

    runBtn.addEventListener('click', () => {
        runProgram(editor.value, 'Turtle is running...', 'Turtle is finished!');
    });

    saveBtn.addEventListener('click', () => {
        saveModal.style.display = 'block';
        projectNameInput.focus();
    });

    closeSaveModal.addEventListener('click', () => {
        saveModal.style.display = 'none';
    });

    confirmSaveBtn.addEventListener('click', () => {
        const name = projectNameInput.value.trim() || 'My Masterpiece';
        saveProject(name, editor.value);
        // The draft now has a name, so New Project can start empty again
        if (localStorage.getItem('logo_draft') === editor.value) {
            localStorage.removeItem('logo_draft');
        }
        loadSavedPrograms();
        selectProject(name);
        statusDisplay.textContent = `Saved "${name}"!`;
        saveModal.style.display = 'none';
        projectNameInput.value = '';
    });

    projectNameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            confirmSaveBtn.click();
        }
    });

    // Handle clicks outside modals
    window.addEventListener('click', (event) => {
        if (event.target === helpModal) {
            helpModal.style.display = 'none';
        }
        if (event.target === saveModal) {
            saveModal.style.display = 'none';
        }
    });

    resetBtn.addEventListener('click', () => {
        turtle.reset();
        clearOutput();
        statusDisplay.textContent = 'Canvas cleared!';
    });

    function openProject(name) {
        selectProject(name);
        loadIntoEditor(name === 'default'
            ? localStorage.getItem('logo_draft') || ''
            : getProjects()[name] || '');
    }

    programSelect.addEventListener('change', () => openProject(programSelect.value));

    // Initialize: reopen whatever was open last time
    loadSavedPrograms();
    const lastProject = localStorage.getItem('logo_current');
    openProject(lastProject in getProjects() ? lastProject : 'default');

    // Default example
    if (editor.value === '' && programSelect.value === 'default') {
        loadIntoEditor(`TO SQUARE :SIZE
  REPEAT 4 [FD :SIZE RT 90]
END

SQUARE 100`);
    }
});
