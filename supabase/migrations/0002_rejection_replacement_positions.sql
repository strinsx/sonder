-- Fresh same-direction replacement Content Ideas are inserted after the
-- highest position in the Deck, so a Deck's positions can extend past the
-- initial 0-19 range after Rejections. Keep positions non-negative and unique
-- per Deck while allowing those replacement cards.
alter table public.idea_cards
  drop constraint if exists idea_cards_position_check;

alter table public.idea_cards
  add constraint idea_cards_position_check check (position >= 0);
