/**
 * Offline-first Pronunciation Engine using Web Speech API (window.speechSynthesis).
 * Supports UK/US accents, speed control, single-word/sentence playback,
 * and full-passage sequential playback with optional shadowing pause.
 */
(function () {
  class AudioEngine {
    constructor() {
      this.synth = window.speechSynthesis || null;
      this.voices = [];
      this.accent = "en-GB"; // "en-GB" or "en-US"
      this.rate = 0.75; // Beginner-friendly default
      this.selectedVoiceURI = "";
      this.shadowPause = false;
      this._queueToken = 0;
      this._pauseTimer = null;
      this.isPlayingPassage = false;
      this.onVoicesReady = null;

      if (this.synth) {
        this._loadVoices();
        if (typeof this.synth.onvoiceschanged !== "undefined") {
          this.synth.onvoiceschanged = () => this._loadVoices();
        }
      }
    }

    _loadVoices() {
      if (!this.synth) return;
      const all = this.synth.getVoices() || [];
      this.voices = all.filter((v) => /^en[-_]/i.test(v.lang));
      if (typeof this.onVoicesReady === "function") {
        this.onVoicesReady(this.voices);
      }
    }

    getEnglishVoices() {
      return this.voices;
    }

    pickVoice(accentOverride) {
      const target = (accentOverride || this.accent || "en-GB").toLowerCase();
      if (!accentOverride && this.selectedVoiceURI) {
        const exact = this.voices.find((v) => v.voiceURI === this.selectedVoiceURI);
        if (exact) return exact;
      }
      const langMatches = this.voices.filter((v) =>
        v.lang.toLowerCase().replace("_", "-").startsWith(target)
      );
      const pool = langMatches.length ? langMatches : this.voices;
      if (!pool.length) return null;

      // Prefer Microsoft Natural / Neural / Google high-quality voices
      const ranked = [...pool].sort((a, b) => {
        const score = (v) => {
          const n = v.name.toLowerCase();
          let s = 0;
          if (n.includes("natural") || n.includes("neural")) s += 50;
          if (n.includes("google")) s += 30;
          if (n.includes("libby") || n.includes("sonia") || n.includes("aria") || n.includes("jenny") || n.includes("ryan") || n.includes("hazel") || n.includes("zira")) s += 20;
          if (v.localService) s += 5;
          return s;
        };
        return score(b) - score(a);
      });
      return ranked[0];
    }

    stop() {
      this._queueToken += 1;
      if (this._pauseTimer) {
        clearTimeout(this._pauseTimer);
        this._pauseTimer = null;
      }
      this.isPlayingPassage = false;
      if (this.synth) {
        this.synth.cancel();
      }
    }

    speak(text, opts = {}) {
      if (!this.synth || !text) return;
      const clean = String(text)
        .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      if (!clean) return;

      this.stop();
      const token = this._queueToken;
      const utter = new SpeechSynthesisUtterance(clean);
      const accent = opts.accent || this.accent;
      utter.lang = accent;
      utter.rate = opts.rate || this.rate;
      const voice = this.pickVoice(opts.accent);
      if (voice) utter.voice = voice;

      utter.onstart = () => {
        if (token === this._queueToken && typeof opts.onStart === "function") {
          opts.onStart();
        }
      };
      utter.onend = () => {
        if (token === this._queueToken && typeof opts.onEnd === "function") {
          opts.onEnd();
        }
      };
      utter.onerror = () => {
        if (token === this._queueToken && typeof opts.onEnd === "function") {
          opts.onEnd();
        }
      };
      this.synth.speak(utter);
    }

    playSequence(sentences, { onSentenceStart, onDone }) {
      if (!this.synth || !sentences || !sentences.length) {
        if (typeof onDone === "function") onDone();
        return;
      }
      this.stop();
      const token = this._queueToken;
      this.isPlayingPassage = true;

      const speakAt = (idx) => {
        if (token !== this._queueToken) return;
        if (idx >= sentences.length) {
          this.isPlayingPassage = false;
          if (typeof onDone === "function") onDone();
          return;
        }
        const clean = String(sentences[idx])
          .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, "$1")
          .replace(/\s+/g, " ")
          .trim();

        if (typeof onSentenceStart === "function") {
          onSentenceStart(idx);
        }

        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = this.accent;
        utter.rate = this.rate;
        const voice = this.pickVoice();
        if (voice) utter.voice = voice;

        const nextStep = () => {
          if (token !== this._queueToken) return;
          const delay = this.shadowPause ? 1500 : 280;
          this._pauseTimer = setTimeout(() => speakAt(idx + 1), delay);
        };
        utter.onend = nextStep;
        utter.onerror = nextStep;
        this.synth.speak(utter);
      };

      speakAt(0);
    }
  }

  window.AudioEngine = AudioEngine;
})();
