import React, { useEffect, useState } from "react";
import { FiSun, FiMoon, FiMenu, FiBell, FiSmartphone } from "react-icons/fi";
import { useAuth } from "../Context/AuthContext";
import { useNavigate } from "react-router-dom";
import { API_URL } from "../api";

function Navbar({ dark, setDark, toggleSidebar }) {
    const { user, lastRealtimeEvent } = useAuth();
    const navigate = useNavigate();

    const [unreadNotifications, setUnreadNotifications] = useState(0);
    const [pushSettings, setPushSettings] = useState({ enabled: false, publicKey: null, subscribed: false });
    const [pushBusy, setPushBusy] = useState(false);
    const [pushError, setPushError] = useState("");

    useEffect(() => {
        const fetchUnreadCount = async () => {
            try {
                const res = await fetch(`${API_URL}/api/notification/notifications`, {
                    method: "GET",
                    credentials: "include",
                });
                if (!res.ok) throw new Error("Failed to fetch notifications");

                const data = await res.json();
                setUnreadNotifications(data.unreadCount || 0);
                const configResponse = await fetch(`${API_URL}/api/notification/push/config`, {
                    credentials: "include",
                });
                if (!configResponse.ok) throw new Error("Failed to load device notification settings");
                const config = await configResponse.json();
                let subscribed = false;
                if ("serviceWorker" in navigator && config.enabled) {
                    const registration = await navigator.serviceWorker.ready;
                    subscribed = Boolean(await registration.pushManager.getSubscription());
                }
                setPushSettings({ ...config, subscribed });
            } catch (err) {
                console.error("Error loading notification settings:", err);
            }
        };

        fetchUnreadCount();
        const interval = window.setInterval(fetchUnreadCount, 60_000);
        return () => window.clearInterval(interval);
    }, [user?.id]);

    useEffect(() => {
        if (!lastRealtimeEvent || lastRealtimeEvent.event === "connected") return;
        if (lastRealtimeEvent.event.startsWith("notification.") || lastRealtimeEvent.event.startsWith("notice.")) {
            fetch(`${API_URL}/api/notification/notifications`, { credentials: "include" })
                .then((response) => {
                    if (!response.ok) throw new Error("Failed to refresh unread notification count");
                    return response.json();
                })
                .then((data) => setUnreadNotifications(data.unreadCount || 0))
                .catch((error) => console.error("Could not refresh notification count:", error));
        }
    }, [lastRealtimeEvent]);

    const togglePushNotifications = async () => {
        setPushBusy(true);
        setPushError("");
        try {
            if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
                throw new Error("This browser does not support device notifications.");
            }
            const registration = await navigator.serviceWorker.ready;
            const currentSubscription = await registration.pushManager.getSubscription();
            if (currentSubscription) {
                const response = await fetch(`${API_URL}/api/notification/push/subscription`, {
                    method: "DELETE",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ endpoint: currentSubscription.endpoint }),
                });
                if (!response.ok) throw new Error("Could not disable device notifications.");
                await currentSubscription.unsubscribe();
                setPushSettings((settings) => ({ ...settings, subscribed: false }));
                return;
            }

            if (!pushSettings.enabled || !pushSettings.publicKey) {
                throw new Error("Device notifications are not configured by the server.");
            }
            const permission = await Notification.requestPermission();
            if (permission !== "granted") throw new Error("Allow notifications in your browser settings to enable alerts.");

            const base64Key = pushSettings.publicKey.replace(/-/g, "+").replace(/_/g, "/");
            const paddedKey = base64Key.padEnd(Math.ceil(base64Key.length / 4) * 4, "=");
            const applicationServerKey = Uint8Array.from(atob(paddedKey), (character) => character.charCodeAt(0));
            const subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey,
            });
            const response = await fetch(`${API_URL}/api/notification/push/subscription`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(subscription.toJSON()),
            });
            if (!response.ok) {
                await subscription.unsubscribe();
                const error = await response.json();
                throw new Error(error.message || "Could not enable device notifications.");
            }
            setPushSettings((settings) => ({ ...settings, subscribed: true }));
        } catch (error) {
            console.error("Device notification setup failed:", error);
            setPushError(error.message || "Could not update device notifications.");
        } finally {
            setPushBusy(false);
        }
    };

    return (
        <nav className="bg-layoutBg text-textMain font-body shadow border-b border-borderSubtle flex justify-between items-center px-4 py-3 md:px-8 sticky top-0 z-50">
            <div className="flex items-center gap-3 flex-shrink-0">
                <button
                    onClick={toggleSidebar}
                    className="p-1 transition duration-DEFAULT hover:text-primary lg:hidden"
                    aria-label="Toggle menu"
                >
                    <FiMenu size={24} />
                </button>

                <h1 className="hidden md:inline font-heading text-xl text-primary md:text-2xl font-bold whitespace-nowrap">
                    NoticeSphere
                </h1>
                <img
                    src="Display/noticesphere.png"
                    alt="NoticeSphere"
                    className="inline md:hidden w-8 h-8"
                />
            </div>

            <div className="flex items-center gap-4 flex-shrink-0">
                <div className="flex flex-col items-center">
                    <button
                        type="button"
                        onClick={togglePushNotifications}
                        disabled={pushBusy || (!pushSettings.enabled && !pushSettings.subscribed)}
                        className="p-1 transition duration-DEFAULT hover:text-primary flex-shrink-0 disabled:opacity-50"
                        aria-label={pushSettings.subscribed ? "Disable device notifications" : "Enable device notifications"}
                        title={pushSettings.subscribed ? "Disable device notifications" : "Enable device notifications"}
                    >
                        <FiSmartphone size={20} />
                    </button>
                    <span className="sr-only">
                        {pushSettings.subscribed ? "Device notifications are on" : "Device notifications are off"}
                    </span>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0 relative cursor-pointer" onClick={() => navigate("/profile")}>
                    <img
                        src={user?.avatar || "Fallback/avatar.png"}
                        alt="avatar"
                        className="w-6 h-6 rounded-full"
                    />
                    <span className="hidden sm:inline text-textMain font-medium truncate max-w-[100px]">
                        {user?.firstName || ""}
                    </span>
                </div>

                <button
                    onClick={() => navigate("/notifications")}
                    className="p-1 transition duration-DEFAULT hover:text-primary relative flex-shrink-0"
                    aria-label="Notifications"
                >
                    <FiBell size={20} />
                    {unreadNotifications > 0 && (
                        <span className="absolute -top-1 -right-1 text-[10px] w-4 h-4 flex items-center justify-center rounded-full bg-red-600 text-white font-bold">
                            {unreadNotifications}
                        </span>
                    )}
                </button>

                <button
                    onClick={() => setDark(!dark)}
                    className="p-1 transition duration-DEFAULT hover:text-primary flex-shrink-0"
                    aria-label="Toggle theme"
                >
                    {dark ? <FiSun size={20} /> : <FiMoon size={20} />}
                </button>
            </div>
            {pushError && (
                <p className="absolute right-4 top-full mt-1 max-w-xs rounded bg-card p-2 text-xs text-error shadow" role="status">
                    {pushError}
                </p>
            )}
        </nav>
    );
}

export default Navbar;
