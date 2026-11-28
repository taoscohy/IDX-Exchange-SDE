import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="status-panel error-panel" role="alert">
          <h1>Something went wrong</h1>
          <p>We couldn’t display this page. Please try again.</p>
          <button onClick={() => this.setState({ hasError: false })}>Try again</button>
          <p><a href="/">Back to listings</a></p>
        </main>
      );
    }
    return this.props.children;
  }
}
