import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CreateLinkModal } from '../components/CreateLinkModal';
import { ToastProvider } from '../contexts/ToastContext';
import { I18nProvider } from '../i18n/I18nContext';

function renderModal(onCreate = vi.fn()) {
  localStorage.setItem('rlnk_locale', 'en');
  return {
    onCreate,
    ...render(
      <I18nProvider>
        <ToastProvider>
          <CreateLinkModal open onClose={vi.fn()} onCreate={onCreate} />
        </ToastProvider>
      </I18nProvider>,
    ),
  };
}

describe('CreateLinkModal', () => {
  it('shows a focusable error summary and preserves input on invalid submission', async () => {
    const { onCreate } = renderModal();

    const urlInput = screen.getByLabelText(/destination url/i) as HTMLInputElement;
    const ttlInput = screen.getByLabelText(/ttl/i) as HTMLInputElement;

    fireEvent.change(urlInput, { target: { value: 'ftp://invalid.example' } });
    fireEvent.change(ttlInput, { target: { value: '0s' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/valid http/i);
    expect(alert).toHaveTextContent(/valid duration/i);
    expect(urlInput.value).toBe('ftp://invalid.example');
    expect(ttlInput.value).toBe('0s');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('submits valid URL and TTL preset and displays the created short URL', async () => {
    const onCreate = vi.fn().mockResolvedValue({
      hash: 'abc12345',
      short_url: 'http://localhost:8080/abc12345',
    });
    renderModal(onCreate);

    fireEvent.change(screen.getByLabelText(/destination url/i), {
      target: { value: 'https://example.com/hello' },
    });
    fireEvent.click(screen.getByRole('button', { name: '24h' }));
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith({
        url: 'https://example.com/hello',
        ttl: '24h',
      });
    });

    expect(await screen.findByText('http://localhost:8080/abc12345')).toBeInTheDocument();
  });
});
