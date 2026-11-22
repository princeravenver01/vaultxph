import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { allCountries } from 'country-telephone-data';
import * as Flags from 'country-flag-icons/react/3x2';

const COUNTRIES = allCountries.map((c) => ({
  name: c.name.replace(/\s*\(.*?\)\s*/g, '').trim(),
  rawName: c.name,
  iso2: c.iso2.toUpperCase(),
  dialCode: c.dialCode,
}));

const DEFAULT_COUNTRY = COUNTRIES.find((c) => c.iso2 === 'PH') || COUNTRIES[0];

function CountryFlag({ iso2 }) {
  const FlagComponent = Flags[iso2];
  if (!FlagComponent) {
    return <span className="vx-country-iso">{iso2}</span>;
  }
  return <FlagComponent className="vx-flag-svg" title={iso2} />;
}

export default function CountryPhoneInput({
  id = 'mobileNumber',
  value,
  onChange,
  required = false,
}) {
  const [selected, setSelected] = useState(DEFAULT_COUNTRY);
  const [localNumber, setLocalNumber] = useState('');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso2.toLowerCase().includes(q) ||
        c.dialCode.includes(q.replace(/^\+/, ''))
    );
  }, [query]);

  const emitFullNumber = (country, num) => {
    const cleaned = num.trim();
    onChange(cleaned ? `+${country.dialCode} ${cleaned}` : '');
  };

  const handleSelectCountry = (country) => {
    setSelected(country);
    setOpen(false);
    emitFullNumber(country, localNumber);
  };

  const handleNumberChange = (e) => {
    const next = e.target.value.replace(/[^\d\s-]/g, '');
    setLocalNumber(next);
    emitFullNumber(selected, next);
  };

  return (
    <div className="vx-phone-wrap" ref={wrapperRef}>
      <button
        type="button"
        className="vx-country-btn"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Selected country ${selected.name} (+${selected.dialCode})`}
      >
        <CountryFlag iso2={selected.iso2} />
        <span className="vx-country-dial">+{selected.dialCode}</span>
        <ChevronDown size={13} className="vx-country-chevron" />
      </button>

      <input
        id={id}
        type="tel"
        className="vx-phone-input"
        placeholder={selected.iso2 === 'PH' ? '917 000 0000' : 'Phone number'}
        value={value === '' && localNumber !== '' ? '' : localNumber}
        onChange={handleNumberChange}
        autoComplete="tel-national"
        required={required}
      />

      {open && (
        <div className="vx-country-dropdown" role="listbox" aria-label="Select country code">
          <div className="vx-country-search-wrap">
            <Search size={14} className="vx-country-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="vx-country-search"
              placeholder="Search country or +code..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="vx-country-list">
            {filteredCountries.length === 0 ? (
              <div className="vx-country-empty">No countries found</div>
            ) : (
              filteredCountries.map((country) => (
                <button
                  key={`${country.iso2}-${country.dialCode}`}
                  type="button"
                  role="option"
                  aria-selected={selected.iso2 === country.iso2}
                  className={`vx-country-option ${
                    selected.iso2 === country.iso2 ? 'is-selected' : ''
                  }`}
                  onClick={() => handleSelectCountry(country)}
                >
                  <CountryFlag iso2={country.iso2} />
                  <span className="vx-country-name">{country.name}</span>
                  <span className="vx-country-dial">+{country.dialCode}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

