// ========== SIDEBAR FUNCTIONALITY ==========

// Update sidebar user info
function updateSidebarUser() {
    const user = getCurrentUser();
    if (!user) return;
    
    const usernameEl = document.getElementById('sidebar-username');
    const avatarEl = document.getElementById('sidebar-avatar');
    
    if (usernameEl) {
        usernameEl.textContent = user.name;
    }
    
    if (avatarEl) {
        avatarEl.textContent = user.avatar || '👤';
    }
}

// Initialize sidebar when logged in
function initSidebar() {
    if (isLoggedIn()) {
        updateSidebarUser();
    }
}

// Call on DOM load
document.addEventListener('DOMContentLoaded', initSidebar);