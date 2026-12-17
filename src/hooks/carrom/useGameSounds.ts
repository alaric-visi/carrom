import { useCallback, useRef } from 'react';

export const useGameSounds = () => {
    const audioContextRef = useRef<AudioContext | null>(null);

    const getAudioContext = useCallback(() => {
        if (!audioContextRef.current) {
            audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
        return audioContextRef.current;
    }, []);

    const playCollisionSound = useCallback((intensity: number = 0.5) => {
        const ctx = getAudioContext();
        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);

        // Click/clack sound - short noise burst
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(800 + intensity * 400, ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.05);

        gainNode.gain.setValueAtTime(0.15 * intensity, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);

        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.08);
    }, [getAudioContext]);

    const playPocketSound = useCallback(() => {
        const ctx = getAudioContext();

        // Create a satisfying "drop" sound with multiple tones
        const frequencies = [600, 400, 250];

        frequencies.forEach((freq, i) => {
            const oscillator = ctx.createOscillator();
            const gainNode = ctx.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(ctx.destination);

            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.03);
            oscillator.frequency.exponentialRampToValueAtTime(freq * 0.5, ctx.currentTime + i * 0.03 + 0.15);

            gainNode.gain.setValueAtTime(0, ctx.currentTime);
            gainNode.gain.linearRampToValueAtTime(0.12, ctx.currentTime + i * 0.03 + 0.01);
            gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.03 + 0.2);

            oscillator.start(ctx.currentTime + i * 0.03);
            oscillator.stop(ctx.currentTime + i * 0.03 + 0.25);
        });
    }, [getAudioContext]);

    const playStrikerSound = useCallback((power: number = 0.5) => {
        const ctx = getAudioContext();

        // Create a "thwack" sound - noise burst with resonance
        const oscillator = ctx.createOscillator();
        const noiseOsc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        const noiseGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        // Main thump
        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);

        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(150 + power * 100, ctx.currentTime);
        oscillator.frequency.exponentialRampToValueAtTime(50, ctx.currentTime + 0.1);

        gainNode.gain.setValueAtTime(0.25 * power, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

        // High frequency click
        noiseOsc.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(ctx.destination);

        filter.type = 'highpass';
        filter.frequency.setValueAtTime(2000, ctx.currentTime);

        noiseOsc.type = 'sawtooth';
        noiseOsc.frequency.setValueAtTime(1000 + power * 500, ctx.currentTime);

        noiseGain.gain.setValueAtTime(0.08 * power, ctx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);

        oscillator.start(ctx.currentTime);
        oscillator.stop(ctx.currentTime + 0.15);
        noiseOsc.start(ctx.currentTime);
        noiseOsc.stop(ctx.currentTime + 0.05);
    }, [getAudioContext]);

    return {
        playCollisionSound,
        playPocketSound,
        playStrikerSound,
    };
};
