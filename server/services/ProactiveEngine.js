import os from 'os';
import { exec } from 'child_process';
import util from 'util';

const execPromise = util.promisify(exec);

class ProactiveEngine {
    constructor(ttsEndpoint = "http://localhost:3001/api/speak") {
        this.ttsEndpoint = ttsEndpoint;
        this.intervalId = null;
        this.lastAlertTime = 0;
        this.checkIntervalMs = 60 * 1000; // Check every 60 seconds
        this.cooldownMs = 5 * 60 * 1000; // Only alert once every 5 mins max
    }

    start() {
        if (this.intervalId) return;
        console.log("[Mythos] Proactive Heartbeat Engine Online.");
        this.intervalId = setInterval(() => this.runDiagnostics(), this.checkIntervalMs);
    }

    stop() {
        if (this.intervalId) clearInterval(this.intervalId);
        this.intervalId = null;
    }

    async runDiagnostics() {
        try {
            const now = Date.now();
            if (now - this.lastAlertTime < this.cooldownMs) return;

            let anomalies = [];

            // 1. Memory Check
            const freeMem = os.freemem();
            const totalMem = os.totalmem();
            const memUsagePercent = ((totalMem - freeMem) / totalMem) * 100;
            if (memUsagePercent > 90) {
                anomalies.push(`Critical memory usage detected at ${memUsagePercent.toFixed(1)} percent.`);
            }

            // 2. CPU Check
            const cpus = os.cpus();
            let idle = 0;
            let total = 0;
            for (let cpu of cpus) {
                for (let type in cpu.times) {
                    total += cpu.times[type];
                }
                idle += cpu.times.idle;
            }
            const cpuUsagePercent = 100 - Math.round(100 * idle / total);
            if (cpuUsagePercent > 95) {
                anomalies.push(`CPU core saturation is peaking at ${cpuUsagePercent} percent.`);
            }

            // 3. Network Anomaly Mock via PowerShell (Check for unusual high connection counts on SYN_SENT)
            try {
                const { stdout } = await execPromise('netstat -an | find /c "SYN_SENT"', { shell: 'powershell.exe' });
                const synCount = parseInt(stdout.trim()) || 0;
                if (synCount > 20) {
                    anomalies.push(`I am detecting unusually high outgoing connection attempts. ${synCount} packets are stuck in SYN_SENT. Possible port scan or network instability.`);
                }
            } catch (e) {
                // Ignore silent powershell errors
            }

            if (anomalies.length > 0) {
                this.lastAlertTime = now;
                const message = `Sir, unauthorized system behavior detected. ${anomalies.join(' ')} I suggest you review the system monitor immediately.`;
                console.log(`[Mythos Alert] ${message}`);
                await this.triggerTTS(message);
            }

        } catch (err) {
            console.error("[Mythos Heartbeat Error]", err.message);
        }
    }

    async triggerTTS(text) {
        try {
            await fetch(this.ttsEndpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text })
            });
        } catch (e) {
            console.error("Failed to push to TTS queue:", e.message);
        }
    }
}

export default new ProactiveEngine();
