import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import LoginGate from './LoginGate';
import { checkAuth, login, requestLoginCode } from '../api/client';

vi.mock('../api/client', () => ({ checkAuth: vi.fn(), login: vi.fn(), requestLoginCode: vi.fn() }));

const fill = (label: string, value: string, button: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: button }));
};

const openGate = async () => {
  render(<LoginGate>adentro</LoginGate>);
  await screen.findByLabelText('Mail');
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkAuth).mockResolvedValue(false);
});

describe('LoginGate', () => {
  it('shows the app when there is a session', async () => {
    vi.mocked(checkAuth).mockResolvedValue(true);
    render(<LoginGate>adentro</LoginGate>);
    expect(await screen.findByText('adentro')).toBeTruthy();
  });

  it('asks for the mail, then for the code, and never for a password', async () => {
    vi.mocked(requestLoginCode).mockResolvedValue('sent');
    vi.mocked(login).mockResolvedValue('wrong');
    await openGate();
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
    fill('Mail', 'owner@example.com', 'Mandame el código');
    await screen.findByLabelText('Código');
    fill('Código', 'ab01-cd23', 'Entrar');
    expect((await screen.findByRole('alert')).textContent).toBe('Código incorrecto o vencido.');
    expect(login).toHaveBeenCalledWith({ code: 'ab01-cd23' });
    fireEvent.click(screen.getByRole('button', { name: 'Pedir otro código' }));
    expect(screen.getByLabelText('Mail')).toBeTruthy();
  });

  it('falls back to the password while email login is not configured', async () => {
    vi.mocked(requestLoginCode).mockResolvedValue('unconfigured');
    vi.mocked(login).mockResolvedValue('limited');
    await openGate();
    fill('Mail', 'owner@example.com', 'Mandame el código');
    await screen.findByLabelText('Contraseña');
    fill('Contraseña', 'x', 'Entrar');
    expect((await screen.findByRole('alert')).textContent).toContain('Demasiados intentos');
    expect(login).toHaveBeenCalledWith({ password: 'x' });
  });

  it('says so when the code could not be sent', async () => {
    vi.mocked(requestLoginCode).mockRejectedValue(new Error('502'));
    await openGate();
    fill('Mail', 'owner@example.com', 'Mandame el código');
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo mandar el código');
  });
});
