export function isEmailValid(email) {
    if (typeof email !== 'string') return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email.trim());
}

export function isPasswordStrong(password) {
    if (typeof password !== 'string') return false;
    const strongRegex = /^(?=.*[A-Z])(?=.*\d).{8,}$/;
    return strongRegex.test(password);
}

export function isUserNameValid(name) {
    const nameRegex = /^[A-Za-z.\-\s]{2,40}$/;
    return typeof name === 'string' && nameRegex.test(name.trim());
}

