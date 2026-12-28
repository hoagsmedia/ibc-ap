import '@testing-library/jest-dom/vitest';
import { afterAll, vi } from 'vitest';

// required for svelte5 + jsdom as jsdom does not support matchMedia
Object.defineProperty(window, 'matchMedia', {
	writable: true,
	enumerable: true,
	value: vi.fn().mockImplementation((query) => ({
		matches: false,
		media: query,
		onchange: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn()
	}))
});

// bits-ui restores the body style 24ms after the last dialog or menu unmounts. Let that timer
// run before jsdom is torn down, or it throws "document is not defined" and fails the run.
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

// add more mocks here if you need them
