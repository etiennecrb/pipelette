// Runs beside the page, on the sound itself: the microphone's samples at 16 kHz, a tenth of a second at a time.

const RATE = 16_000;
const CHUNK = RATE / 10;

class Recorder extends AudioWorkletProcessor {
	#chunk = new Float32Array(CHUNK);
	#filled = 0;
	/** What is summed for the next sample, and how far the source is into it. */
	#sum = 0;
	#count = 0;
	#phase = 0;

	process([[samples]]) {
		if (samples === undefined) {
			return true;
		}
		// Each sample at 16 kHz is the mean of those of the microphone it covers, which is enough for speech.
		const step = RATE / sampleRate;
		for (const sample of samples) {
			this.#sum += sample;
			this.#count++;
			this.#phase += step;
			if (this.#phase >= 1) {
				this.#phase -= 1;
				this.#chunk[this.#filled++] = this.#sum / this.#count;
				this.#sum = 0;
				this.#count = 0;
				if (this.#filled === CHUNK) {
					this.port.postMessage(this.#chunk);
					this.#chunk = new Float32Array(CHUNK);
					this.#filled = 0;
				}
			}
		}
		return true;
	}
}

registerProcessor("recorder", Recorder);
