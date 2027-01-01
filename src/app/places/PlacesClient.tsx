'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MAX_SAVED_PLACES } from '@/lib/constants';
import { clearActivePlace, removePlace, selectPlace, useAppState } from '@/lib/client/store';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { PlaceCard } from './PlaceCard';
import { PlaceForm } from './PlaceForm';
import type { PlaceFormSavedResult } from './PlaceForm';
import { ArrowLeftIcon, DeviceIcon, MapPinIcon, PlusIcon } from './icons';
import { scrollElementBelowHeader } from './utils';
import styles from './places.module.css';

interface FormState {
  mode: 'add' | 'edit';
  placeId: string | null;
  key: number;
  focusSignal: number;
}

interface FocusRequest {
  target: 'place' | 'list';
  id?: string;
  nonce: number;
}

export function PlacesClient() {
  const { places, activePlaceId, reference, hydrated } = useAppState();
  const [formState, setFormState] = useState<FormState | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const formTriggerRef = useRef<HTMLElement | null>(null);
  const formKeyRef = useRef(0);
  const focusNonceRef = useRef(0);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);

  const activePlace = activePlaceId
    ? places.find((place) => place.id === activePlaceId) ?? null
    : null;
  const pendingDelete = pendingDeleteId
    ? places.find((place) => place.id === pendingDeleteId) ?? null
    : null;
  const editingPlace =
    formState?.mode === 'edit' && formState.placeId
      ? places.find((place) => place.id === formState.placeId) ?? null
      : null;
  const openForm = formState && (formState.mode === 'add' || editingPlace) ? formState : null;
  const atLimit = places.length >= MAX_SAVED_PLACES;

  // Move focus (and scroll if needed) after list-changing actions so focus is never lost.
  useEffect(() => {
    if (!focusRequest) return;
    const target =
      focusRequest.target === 'place' && focusRequest.id
        ? document.getElementById(`place-title-${focusRequest.id}`)
        : listHeadingRef.current;
    if (target) {
      target.focus({ preventScroll: true });
      scrollElementBelowHeader(target);
    }
    setFocusRequest(null);
  }, [focusRequest]);

  function nextFocus(target: 'place' | 'list', id?: string) {
    focusNonceRef.current += 1;
    setFocusRequest({ target, id, nonce: focusNonceRef.current });
  }

  function openAdd(trigger: HTMLElement | null) {
    if (atLimit) {
      setStatus(`You can save up to ${MAX_SAVED_PLACES} places. Delete one and try again.`);
      return;
    }
    formTriggerRef.current = trigger;
    setPendingDeleteId(null);
    setStatus('');
    if (formState?.mode === 'add') {
      // Already adding: keep what was typed and just bring the form back into view.
      setFormState({ ...formState, focusSignal: formState.focusSignal + 1 });
      return;
    }
    formKeyRef.current += 1;
    setFormState({
      mode: 'add',
      placeId: null,
      key: formKeyRef.current,
      focusSignal: 0,
    });
  }

  function openEdit(placeId: string, trigger: HTMLElement | null) {
    formTriggerRef.current = trigger;
    setPendingDeleteId(null);
    setStatus('');
    if (formState?.mode === 'edit' && formState.placeId === placeId) {
      // Already editing this place: keep unsaved edits and bring the form back into view.
      setFormState({ ...formState, focusSignal: formState.focusSignal + 1 });
      return;
    }
    formKeyRef.current += 1;
    setFormState({
      mode: 'edit',
      placeId,
      key: formKeyRef.current,
      focusSignal: 0,
    });
  }

  function handleCancelForm() {
    setFormState(null);
    const trigger = formTriggerRef.current;
    formTriggerRef.current = null;
    if (trigger) {
      // Wait for the form to unmount so focus scrolling lands on the final layout.
      window.requestAnimationFrame(() => {
        if (trigger.isConnected) trigger.focus();
      });
    }
  }

  function handleSaved(result: PlaceFormSavedResult) {
    const wasActive = result.mode === 'edit' && activePlaceId === result.id;
    formTriggerRef.current = null;
    setFormState(null);
    if (result.mode === 'add') {
      setStatus(`Saved “${result.label}”. Now showing nearby flights around ${result.label}.`);
    } else {
      setStatus(
        wasActive
          ? `Updated “${result.label}”. Nearby flights now use the new details.`
          : `Updated “${result.label}”.`,
      );
    }
    nextFocus('place', result.id);
  }

  function handleUse(placeId: string) {
    const place = places.find((item) => item.id === placeId);
    if (!place) return;
    if (selectPlace(placeId)) {
      setStatus(`Now showing nearby flights around ${place.label}.`);
      nextFocus('place', placeId);
    }
  }

  function handleClearActive() {
    clearActivePlace();
    setStatus('Switched to the demo location (Berlin).');
    nextFocus('list');
  }

  function handleConfirmDelete() {
    if (!pendingDelete) return;
    const { id, label } = pendingDelete;
    const wasActive = activePlaceId === id;
    const wasEditing = formState?.mode === 'edit' && formState.placeId === id;
    removePlace(id);
    setPendingDeleteId(null);
    if (wasEditing) {
      formTriggerRef.current = null;
      setFormState(null);
    }
    setStatus(
      wasActive
        ? `Deleted “${label}”. Nearby flights now use the demo location.`
        : `Deleted “${label}”.`,
    );
    nextFocus('list');
  }

  return (
    <div className="page">
      <header className={styles.header}>
        <span className="eyebrow">Saved places</span>
        <h1 className="displayTitle">Your reference points</h1>
        <p className="lede">
          Each place keeps a centre point and a radius from 5 to 50 km, and can be used as the
          nearby reference point in one tap.
        </p>
        <div className={styles.headerRow}>
          <p className={styles.localNote}>
            <DeviceIcon size={16} />
            <span>
              Local-first: your places are stored in this browser on this device only. Cloud sync
              isn’t configured yet.
            </span>
          </p>
          <Link href="/" className={`btn ${styles.headerLink}`}>
            <ArrowLeftIcon size={16} />
            Back to Nearby
          </Link>
        </div>
      </header>

      {!hydrated ? (
        <div
          className={`card ${styles.loadingCard}`}
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <span className="spinner" aria-hidden="true" />
          <span>Loading your places…</span>
        </div>
      ) : (
        <>
          {activePlace && (
            <section className={styles.activeBanner} aria-label="Active reference">
              <div className={styles.activeBannerText}>
                <span className={styles.activeBannerLabel}>Active reference</span>
                <p className={styles.activeText}>
                  Now showing nearby flights around <strong>{activePlace.label}</strong>.
                </p>
              </div>
              <div className={styles.activeBannerActions}>
                <Link href="/" className={`btn btnPrimary ${styles.bannerBtn}`}>
                  Open Nearby
                </Link>
                <button
                  type="button"
                  className={`btn ${styles.bannerBtn}`}
                  onClick={handleClearActive}
                >
                  Use demo location
                </button>
              </div>
            </section>
          )}

          <div role="status" aria-live="polite" className={styles.pageStatus}>
            {status}
          </div>

          <div className={`${styles.layout} ${openForm ? styles.layoutWithForm : ''}`}>
            <div className={styles.listColumn}>
              <section className={styles.listSection} aria-labelledby="places-list-heading">
                <div className={styles.listHeader}>
                  <div className={styles.listHeading}>
                    <h2
                      id="places-list-heading"
                      ref={listHeadingRef}
                      tabIndex={-1}
                      className={`sectionTitle ${styles.listTitle}`}
                    >
                      Saved places
                    </h2>
                    <p className={styles.count}>
                      {places.length === 0
                        ? 'No places saved yet'
                        : `${places.length} of ${MAX_SAVED_PLACES} saved`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={`btn btnPrimary ${styles.addBtn}`}
                    onClick={(event) => openAdd(event.currentTarget)}
                    disabled={atLimit}
                    aria-describedby={atLimit ? 'places-limit-note' : undefined}
                  >
                    <PlusIcon size={16} />
                    Add a place
                  </button>
                </div>

                {atLimit && (
                  <p id="places-limit-note" className={styles.limitNote}>
                    You’ve saved the maximum of {MAX_SAVED_PLACES} places. Delete one to add
                    another.
                  </p>
                )}

                {places.length === 0 ? (
                  <div className={`emptyState ${styles.emptyState}`}>
                    <span className={styles.emptyIcon}>
                      <MapPinIcon size={26} />
                    </span>
                    <strong>No saved places yet</strong>
                    <p className={styles.emptyText}>
                      Save a home, work or favourite spotting spot to switch the nearby reference
                      in one tap.
                    </p>
                    <button
                      type="button"
                      className={`btn btnPrimary ${styles.emptyBtn}`}
                      onClick={(event) => openAdd(event.currentTarget)}
                    >
                      Add your first place
                    </button>
                  </div>
                ) : (
                  <ul className={styles.cards}>
                    {places.map((place) => (
                      <PlaceCard
                        key={place.id}
                        place={place}
                        isActive={activePlaceId === place.id}
                        onUse={handleUse}
                        onEdit={openEdit}
                        onDelete={setPendingDeleteId}
                      />
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {openForm && (
              <div className={styles.formColumn}>
                <PlaceForm
                  key={`${openForm.mode}-${openForm.placeId ?? 'new'}-${openForm.key}`}
                  mode={openForm.mode}
                  place={editingPlace}
                  reference={reference}
                  focusSignal={openForm.focusSignal}
                  onSaved={handleSaved}
                  onCancel={handleCancelForm}
                />
              </div>
            )}
          </div>

          {pendingDelete && (
            <ConfirmDeleteDialog
              place={pendingDelete}
              isActive={activePlaceId === pendingDelete.id}
              onCancel={() => setPendingDeleteId(null)}
              onConfirm={handleConfirmDelete}
            />
          )}
        </>
      )}
    </div>
  );
}
