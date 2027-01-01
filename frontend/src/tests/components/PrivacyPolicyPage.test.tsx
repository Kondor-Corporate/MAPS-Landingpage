import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrivacyPolicyPage } from '@/modules/public-web/pages/PrivacyPolicyPage';

describe('PrivacyPolicyPage', () => {
  it('explica qué datos se piden, qué se publica y cómo ejercer los derechos', () => {
    render(<PrivacyPolicyPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Política de privacidad' })).toBeVisible();
    for (const name of [
      'Qué datos pedimos',
      'Para qué los usamos',
      'Quién puede verlos',
      'Tus derechos',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeVisible();
    }
    expect(screen.getByText(/tu dni y tu correo de acceso no se publican/i)).toBeVisible();
    expect(screen.getByText(/ley 25\.326/i)).toBeVisible();
  });
});
