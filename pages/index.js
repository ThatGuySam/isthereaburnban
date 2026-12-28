import React, { Component } from 'react'
import { Provider } from 'react-redux'
import { initStore } from '../store'
import initFBAnalytics from '../helpers/facebookAnalytics'
import IsThereABurnBan from '../components/IsThereABurnBan'
// checking - #9a9a9a
// success - #8bc34a

export default class Index extends Component {
  store = initStore()

  componentDidMount() {
    initFBAnalytics()
  }

  render () {
    return (
      <Provider store={this.store}>
        <IsThereABurnBan />
      </Provider>
    )
  }
}
