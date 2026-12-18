"use client";

import { Component, type ReactNode } from "react";

interface Props {
  onError: (message: string) => void;
  children: ReactNode;
}

/** Keeps a map crash (render or chunk load) from taking the board down with it. */
export class MapBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error.message || "Map failed to load");
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
