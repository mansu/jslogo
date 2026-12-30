document.addEventListener('DOMContentLoaded', () => {
    const editor = document.getElementById('logo-editor');
    const highlight = document.getElementById('editor-highlight');

    const keywords = new Set(['FD', 'BK', 'RT', 'LT', 'REPEAT', 'REPCOUNT', 'TO', 'DEF', 'END', 'STOP', 'MAKE', 'VAR', 'PRINT', 'PR', 'IF', 'IFELSE', 'PU', 'PD', 'CS', 'SETCOLOR', 'FORWARD', 'BACK', 'RIGHT', 'LEFT', 'PENUP', 'PENDOWN', 'CLEARSCREEN']);

    // Comment, "word or :variable, number, word, bracket, anything else
    const tokenRegex = /(;[^\n]*)|("[^\s\[\]();"]+"?|:[a-zA-Z_]\w*)|(\d+(?:\.\d*)?|\.\d+)|([a-zA-Z_]\w*)|([\[\]])|[^]/g;

    function escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function updateHighlight() {
        const html = editor.value.replace(tokenRegex, (text, comment, variable, number, word, bracket) => {
            let cls = null;
            if (comment) cls = 'hl-comment';
            else if (variable) cls = 'hl-var';
            else if (number) cls = 'hl-num';
            else if (word && keywords.has(word.toUpperCase())) cls = 'hl-kw';
            else if (bracket) cls = 'hl-bracket';

            const escaped = escapeHtml(text);
            return cls ? `<span class="${cls}">${escaped}</span>` : escaped;
        });

        highlight.innerHTML = html + '\n';
    }

    editor.addEventListener('input', updateHighlight);
    editor.addEventListener('scroll', () => {
        highlight.scrollTop = editor.scrollTop;
        highlight.scrollLeft = editor.scrollLeft;
    });

    updateHighlight();
});
