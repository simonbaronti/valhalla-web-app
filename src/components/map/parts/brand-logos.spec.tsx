import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrandLogos } from './brand-logos';

describe('BrandLogos', () => {
  it('should render without crashing', () => {
    expect(() => render(<BrandLogos />)).not.toThrow();
  });

  it('should render only the Valhalla link (no FOSSGIS branding)', () => {
    render(<BrandLogos />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute(
      'href',
      'https://github.com/valhalla/valhalla'
    );
  });

  it('should open links in new tab', () => {
    render(<BrandLogos />);
    const links = screen.getAllByRole('link');
    links.forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noreferrer');
    });
  });

  it('should not render a FOSSGIS logo element', () => {
    const { container } = render(<BrandLogos />);
    expect(container.querySelector('.fossgis-logo')).not.toBeInTheDocument();
  });

  it('should render Valhalla logo element', () => {
    const { container } = render(<BrandLogos />);
    const valhallaLogo = container.querySelector('.valhalla-logo');
    expect(valhallaLogo).toBeInTheDocument();
  });
});
