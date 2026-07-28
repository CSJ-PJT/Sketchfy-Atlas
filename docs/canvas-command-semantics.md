# Canvas command semantics

- A pen, brush, or eraser gesture becomes one completed stroke when its pointer ends.
- Undo removes the latest completed visible stroke. It applies optimistically on the drawer and is broadcast once to other participants.
- Clear removes all completed strokes. Clear is destructive: Undo does not restore a cleared canvas.
- The canvas history is replayed after resize and after a snapshot. Replay renders completed history in order.
- A snapshot contains the sender's current visible history; a late joiner replaces its local history with that snapshot.
- Round changes clear canvas history. Events queued before subscription are sent in original order, and channel close discards unsent events.

Realtime canvas messages are serialized per channel. This prevents a late `stroke_points` broadcast from being rendered after the later `undo` that removes that stroke.
