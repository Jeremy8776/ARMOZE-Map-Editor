/**
 * Docs window behaviour. The docs open in their own window, so "back to
 * editor" closes this window instead of loading a second, empty editor.
 */
window.lucide?.createIcons();

document.querySelectorAll('a[href="index.html"]').forEach(link => {
    link.addEventListener('click', (event) => {
        event.preventDefault();
        window.close();
    });
});
